import assert from 'node:assert/strict';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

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

test('customer search cannot submit an enclosing form', async (t) => {
  const vite = await createFrontendServer(t);
  const { default: CustomerSearch } = await vite.ssrLoadModule(
    '/src/components/CustomerSearch.jsx',
  );
  const markup = renderToStaticMarkup(React.createElement(CustomerSearch, {
    onSelect: () => {},
  }));

  assert.match(markup, /role="search"/);
  assert.doesNotMatch(markup, /<form\b/i);
  assert.match(markup, /<button[^>]*type="button"[^>]*>Search<\/button>/);
  assert.match(markup, /minLength="2"/);
  assert.match(markup, /required=""/);
});

test('customer search passes the query through Axios parameter encoding', async (t) => {
  const vite = await createFrontendServer(t);
  const { apiClient } = await vite.ssrLoadModule('/src/services/apiClient.js');
  const { searchCustomers } = await vite.ssrLoadModule(
    '/src/services/operationsService.js',
  );
  const originalGet = apiClient.get;
  let requestUrl = '';
  apiClient.get = async (url, config) => {
    requestUrl = apiClient.getUri({ url, ...config });
    return { data: { status: 'success', data: { customers: [] } } };
  };

  try {
    const query = 'alice+staff@example.com & 01712345678';
    assert.deepEqual(await searchCustomers(query, 'registered'), []);
    const parsedUrl = new URL(requestUrl, 'http://localhost');
    assert.equal(parsedUrl.pathname, '/api/customers/search');
    assert.equal(parsedUrl.searchParams.get('q'), query);
    assert.equal(parsedUrl.searchParams.get('type'), 'registered');
  } finally {
    apiClient.get = originalGet;
  }
});
