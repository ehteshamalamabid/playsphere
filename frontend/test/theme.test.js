import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  applyThemePreference,
  resolveTheme,
  THEME_STORAGE_KEY,
} from '../src/utils/themePreferences.js';

test('saved appearance is restored and invalid values fall back safely', () => {
  assert.equal(resolveTheme('dark', 'light'), 'dark');
  assert.equal(resolveTheme('light', 'dark'), 'light');
  assert.equal(resolveTheme('unknown', 'dark'), 'dark');
  assert.equal(resolveTheme(null, 'unknown'), 'light');
});

test('theme changes update the document and persist the selected appearance', () => {
  const rootElement = { dataset: {}, style: {} };
  const saved = new Map();
  const storage = {
    setItem(key, value) {
      saved.set(key, value);
    },
  };

  applyThemePreference('dark', rootElement, storage);

  assert.equal(rootElement.dataset.theme, 'dark');
  assert.equal(rootElement.style.colorScheme, 'dark');
  assert.equal(saved.get(THEME_STORAGE_KEY), 'dark');
});

test('dark theme uses charcoal-green surfaces and shared sidebar tokens', async () => {
  const css = await readFile(new URL('../src/styles/global.css', import.meta.url), 'utf8');
  assert.match(css, /--color-bg:\s*#121714;/);
  assert.match(css, /--color-sidebar:\s*#171f1b;/);
  assert.match(css, /--color-surface:\s*#202b25;/);
  assert.match(css, /--color-border:\s*#354239;/);
  assert.match(css, /--color-text:\s*#e8eee9;/);
  assert.match(css, /--color-muted:\s*#a5b2a9;/);
  assert.match(css, /\.app-sidebar\s*\{[^}]*background:\s*var\(--color-sidebar\)/s);
  assert.match(css, /\.input\s*\{[^}]*background:\s*var\(--color-surface\)/s);
});
