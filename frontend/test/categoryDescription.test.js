import assert from 'node:assert/strict';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import {
  categoryDescriptionError,
  categoryDescriptionFormValue,
  categoryDescriptionText,
  MAX_CATEGORY_DESCRIPTION_LENGTH,
  normalizeCategoryDescription,
} from '../src/utils/categoryDescription.js';
import { validateCategoryDetails } from '../src/utils/managementValidation.js';

test('category descriptions trim for submission and empty values clear to null', () => {
  assert.equal(normalizeCategoryDescription('  Console gaming  '), 'Console gaming');
  assert.equal(normalizeCategoryDescription(' \t '), null);
  assert.equal(normalizeCategoryDescription(null), null);
});

test('category description accepts the limit and rejects longer input', () => {
  assert.equal(categoryDescriptionError('x'.repeat(MAX_CATEGORY_DESCRIPTION_LENGTH)), '');
  assert.match(categoryDescriptionError('x'.repeat(501)), /500 characters or fewer/);
  assert.match(categoryDescriptionError(123), /must be text/);
  assert.deepEqual(
    validateCategoryDetails({
      name: 'Console',
      baseHourlyRate: '25.00',
      description: 'x'.repeat(501),
    }),
    { description: 'Category description must be 500 characters or fewer.' },
  );
});

test('category descriptions populate editing fields and empty descriptions render no text', () => {
  assert.equal(categoryDescriptionFormValue('Existing category details'), 'Existing category details');
  assert.equal(categoryDescriptionFormValue(null), '');
  assert.equal(categoryDescriptionText('  Category details  '), 'Category details');
  assert.equal(categoryDescriptionText(' \t '), '');
  assert.equal(categoryDescriptionText(null), '');
});

test('Owner form and category description components render the expected accessible UI', async (t) => {
  const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const vite = await createServer({
    configFile: path.join(frontendRoot, 'vite.config.js'),
    root: frontendRoot,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  });
  t.after(() => vite.close());

  const { default: CategoriesPage } = await vite.ssrLoadModule(
    '/src/pages/owner/CategoriesPage.jsx',
  );
  const ownerMarkup = renderToStaticMarkup(React.createElement(CategoriesPage));
  assert.match(ownerMarkup, /Category Description/);
  assert.match(ownerMarkup, /0 \/ 500 characters/);
  assert.match(ownerMarkup, /Category image \(optional\)/);

  const { default: DescriptionField } = await vite.ssrLoadModule(
    '/src/components/CategoryDescriptionField.jsx',
  );
  const editValue = categoryDescriptionFormValue('Existing details');
  const editMarkup = renderToStaticMarkup(React.createElement(DescriptionField, {
    id: 'edit-description',
    value: editValue,
    onChange: () => {},
  }));
  assert.match(editMarkup, /<textarea[^>]*maxlength="500"/i);
  assert.match(editMarkup, /Existing details/);

  const { default: Description } = await vite.ssrLoadModule(
    '/src/components/CategoryDescription.jsx',
  );
  assert.match(
    renderToStaticMarkup(React.createElement(Description, {
      description: 'Useful station details',
    })),
    /Useful station details/,
  );
  assert.equal(
    renderToStaticMarkup(React.createElement(Description, { description: null })),
    '',
  );
});
