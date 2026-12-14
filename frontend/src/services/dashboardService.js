import { getApiErrorMessage } from '../utils/apiErrors.js';
import { apiClient } from './apiClient.js';

const stableCollections = {
  employees: '/api/users/employees',
};
const stableCollectionTtlMs = 30_000;
const stableCollectionCache = new Map();
const collectionVersions = new Map();
const inFlightCollections = new Map();

export function invalidateDashboardCache(collection) {
  const path = stableCollections[collection];
  if (!path) throw new Error(`Unsupported dashboard cache collection: ${collection}`);

  stableCollectionCache.delete(path);
  collectionVersions.set(path, (collectionVersions.get(path) || 0) + 1);
}

async function fetchCollection(path, key, label, requestScope) {
  const cacheKey = Object.keys(stableCollections).find(
    (collection) => stableCollections[collection] === path,
  );
  const version = cacheKey ? (collectionVersions.get(path) || 0) : 0;
  const cached = cacheKey ? stableCollectionCache.get(path) : null;
  if (cached?.version === version && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const requestKey = `${requestScope}:${path}:${version}`;
  const existingRequest = inFlightCollections.get(requestKey);
  if (existingRequest) return existingRequest;

  const request = (async () => {
    try {
      const { data } = await apiClient.get(path);
      const items = data?.data?.[key];
      if (data?.status !== 'success' || !Array.isArray(items)) {
        throw new Error(`The API returned an invalid ${label} response.`);
      }
      return { items, error: null };
    } catch (error) {
      return { items: null, error: getApiErrorMessage(error) };
    }
  })();
  inFlightCollections.set(requestKey, request);

  try {
    const result = await request;
    if (cacheKey && !result.error && version === (collectionVersions.get(path) || 0)) {
      stableCollectionCache.set(path, {
        version,
        expiresAt: Date.now() + stableCollectionTtlMs,
        result,
      });
    }
    return result;
  } finally {
    if (inFlightCollections.get(requestKey) === request) {
      inFlightCollections.delete(requestKey);
    }
  }
}

export async function fetchDashboardData(role, onSection, actorId = role) {
  const requests = {
    stations: ['/api/stations', 'stations', 'station'],
    categories: ['/api/categories', 'categories', 'category'],
    reservations: ['/api/reservations', 'reservations', 'reservation'],
    payments: [
      role === 'CUSTOMER' ? '/api/payments' : '/api/payments?limit=5',
      'payments',
      'payment',
    ],
  };

  if (role === 'OWNER') {
    requests.employees = ['/api/users/employees', 'employees', 'employee'];
  }

  if (role === 'OWNER' || role === 'EMPLOYEE') {
    requests.activeSessions = ['/api/sessions/active', 'sessions', 'active session'];
    requests.sessionHistory = ['/api/sessions/history?limit=5', 'sessions', 'session history'];
  }

  const results = await Promise.all(
    Object.entries(requests).map(async ([name, [path, key, label]]) => {
      const section = await fetchCollection(path, key, label, `${role}:${actorId}`);
      onSection?.(name, section);
      return [name, section];
    }),
  );
  return Object.fromEntries(results);
}
