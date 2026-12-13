import { getApiErrorMessage } from '../utils/apiErrors.js';
import { apiClient } from './apiClient.js';

async function fetchCollection(path, key, label) {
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
}

export async function fetchDashboardData(role) {
  const requests = {
    stations: ['/api/stations', 'stations', 'station'],
    categories: ['/api/categories', 'categories', 'category'],
    reservations: ['/api/reservations', 'reservations', 'reservation'],
    payments: ['/api/payments', 'payments', 'payment'],
  };

  if (role === 'OWNER') {
    requests.employees = ['/api/users/employees', 'employees', 'employee'];
  }

  if (role === 'OWNER' || role === 'EMPLOYEE') {
    requests.activeSessions = ['/api/sessions/active', 'sessions', 'active session'];
    requests.sessionHistory = ['/api/sessions/history', 'sessions', 'session history'];
  }

  const results = await Promise.all(
    Object.entries(requests).map(async ([name, [path, key, label]]) => [
      name,
      await fetchCollection(path, key, label),
    ]),
  );
  return Object.fromEntries(results);
}
