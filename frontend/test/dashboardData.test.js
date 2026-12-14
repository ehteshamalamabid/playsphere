import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import path from 'node:path';
import test from 'node:test';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const ownerPaths = [
  '/api/stations',
  '/api/categories',
  '/api/reservations',
  '/api/payments?limit=5',
  '/api/users/employees',
  '/api/sessions/active',
  '/api/sessions/history?limit=5',
];

async function createFrontendServer(t) {
  const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const vite = await createServer({
    configFile: path.join(frontendRoot, 'vite.config.js'),
    root: frontendRoot,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  });
  t.after(() => vite.close());
  return vite;
}

async function loadDashboardService(vite) {
  const [{ apiClient }, dashboardService] = await Promise.all([
    vite.ssrLoadModule('/src/services/apiClient.js'),
    vite.ssrLoadModule('/src/services/dashboardService.js'),
  ]);
  return { apiClient, ...dashboardService };
}

function responseFor(path, items = []) {
  const key = path.includes('employees')
    ? 'employees'
    : path.includes('stations')
      ? 'stations'
      : path.includes('categories')
        ? 'categories'
        : path.includes('reservations')
          ? 'reservations'
          : path.includes('payments')
            ? 'payments'
            : 'sessions';
  return { data: { status: 'success', data: { [key]: items } } };
}

function invalidateStableCollections(invalidateDashboardCache) {
  invalidateDashboardCache('employees');
}

test('dashboard sections publish independently while all requests run concurrently', async (t) => {
  const vite = await createFrontendServer(t);
  const {
    apiClient,
    fetchDashboardData,
    invalidateDashboardCache,
  } = await loadDashboardService(vite);
  const originalGet = apiClient.get;
  t.after(() => {
    apiClient.get = originalGet;
    invalidateStableCollections(invalidateDashboardCache);
  });
  invalidateStableCollections(invalidateDashboardCache);

  const calls = [];
  const resolvers = new Map();
  const published = [];
  let resolveFirstSection;
  const firstSection = new Promise((resolve) => {
    resolveFirstSection = resolve;
  });

  apiClient.get = (path) => {
    calls.push(path);
    return new Promise((resolve) => resolvers.set(path, resolve));
  };
  const dashboardRequest = fetchDashboardData('OWNER', (name, state) => {
    published.push(name);
    if (name === 'stations') resolveFirstSection(state);
  }, 'owner-1');

  assert.deepEqual(calls, ownerPaths);
  resolvers.get('/api/stations')(responseFor('/api/stations', [{ id: 'station-1' }]));
  assert.deepEqual(await firstSection, {
    items: [{ id: 'station-1' }],
    error: null,
  });
  assert.deepEqual(published, ['stations']);

  for (const path of ownerPaths.filter((item) => item !== '/api/stations')) {
    resolvers.get(path)(responseFor(path));
  }
  const result = await dashboardRequest;
  assert.deepEqual(Object.keys(result).sort(), [
    'activeSessions',
    'categories',
    'employees',
    'payments',
    'reservations',
    'sessionHistory',
    'stations',
  ]);
  assert.equal(published.length, ownerPaths.length);
});

test('identical in-flight overview reads are shared but isolated by account', async (t) => {
  const vite = await createFrontendServer(t);
  const {
    apiClient,
    fetchDashboardData,
    invalidateDashboardCache,
  } = await loadDashboardService(vite);
  const originalGet = apiClient.get;
  t.after(() => {
    apiClient.get = originalGet;
    invalidateStableCollections(invalidateDashboardCache);
  });
  invalidateStableCollections(invalidateDashboardCache);

  const calls = [];
  const resolvers = new Map();
  apiClient.get = (path) => {
    calls.push(path);
    return new Promise((resolve) => {
      const current = resolvers.get(path) || [];
      current.push(resolve);
      resolvers.set(path, current);
    });
  };

  const first = fetchDashboardData('CUSTOMER', undefined, 'customer-1');
  const duplicate = fetchDashboardData('CUSTOMER', undefined, 'customer-1');
  const otherAccount = fetchDashboardData('CUSTOMER', undefined, 'customer-2');
  assert.equal(calls.length, 8);
  assert.equal(calls.filter((path) => path === '/api/reservations').length, 2);

  for (const path of new Set(calls)) {
    const responses = resolvers.get(path) || [];
    for (const resolve of responses) resolve(responseFor(path));
  }
  const results = await Promise.all([first, duplicate, otherAccount]);
  assert.deepEqual(results[0], results[1]);
  assert.deepEqual(results[1], results[2]);
});

test('only nonfinancial owner reference data is briefly cached and mutations invalidate it', async (t) => {
  const vite = await createFrontendServer(t);
  const {
    apiClient,
    fetchDashboardData,
    invalidateDashboardCache,
  } = await loadDashboardService(vite);
  const { createEmployee } = await vite.ssrLoadModule(
    '/src/services/ownerManagementService.js',
  );
  const originalGet = apiClient.get;
  const originalPost = apiClient.post;
  t.after(() => {
    apiClient.get = originalGet;
    apiClient.post = originalPost;
    invalidateStableCollections(invalidateDashboardCache);
  });
  invalidateStableCollections(invalidateDashboardCache);

  const calls = [];
  apiClient.get = async (path) => {
    calls.push(path);
    return responseFor(path);
  };

  await fetchDashboardData('OWNER', undefined, 'owner-1');
  await fetchDashboardData('OWNER', undefined, 'owner-1');
  assert.equal(calls.filter((path) => path === '/api/categories').length, 2);
  assert.equal(calls.filter((path) => path === '/api/users/employees').length, 1);
  assert.equal(calls.filter((path) => path === '/api/payments?limit=5').length, 2);
  assert.equal(calls.filter((path) => path === '/api/stations').length, 2);

  apiClient.post = async () => ({
    data: {
      status: 'success',
      data: {
        user: {
          id: 'employee-2',
          name: 'Employee Two',
          email: 'employee2@example.test',
          role: 'EMPLOYEE',
          status: 'ACTIVE',
        },
      },
    },
  });
  await createEmployee({
    name: 'Employee Two',
    email: 'employee2@example.test',
    password: 'a-test-only-password',
  });
  await fetchDashboardData('OWNER', undefined, 'owner-1');
  assert.equal(calls.filter((path) => path === '/api/categories').length, 3);
  assert.equal(calls.filter((path) => path === '/api/users/employees').length, 2);
  assert.equal(calls.filter((path) => path === '/api/payments?limit=5').length, 3);
});

test('dashboard panels render independent loading, error, empty, and ready states', async (t) => {
  const vite = await createFrontendServer(t);
  const { default: DashboardPanel } = await vite.ssrLoadModule(
    '/src/components/DashboardPanel.jsx',
  );
  const renderPanel = (state) => renderToStaticMarkup(createElement(DashboardPanel, {
    id: 'stations',
    title: 'Stations',
    state,
    children: (items) => createElement('p', null, `${items.length} stations loaded`),
  }));

  assert.match(renderPanel(null), /role="status">Loading stations/);
  assert.match(renderPanel({ items: null, error: 'Could not load stations.' }), /role="alert"/);
  assert.match(renderPanel({ items: [], error: null }), /No stations yet/);
  assert.match(renderPanel({ items: [{ id: 'station-1' }], error: null }), /1 stations loaded/);
});
