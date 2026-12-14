import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { dashboardPathByRole, roleNavigation } from '../src/layouts/navigation.js';

const frontendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stylesheet = readFileSync(
  path.join(frontendDirectory, 'src', 'styles', 'global.css'),
  'utf8',
);

function mediaContents(query) {
  const marker = `@media ${query}`;
  const start = stylesheet.indexOf(marker);
  assert.notEqual(start, -1, `Missing ${marker}`);
  const openBrace = stylesheet.indexOf('{', start);
  let depth = 0;
  for (let index = openBrace; index < stylesheet.length; index += 1) {
    if (stylesheet[index] === '{') depth += 1;
    if (stylesheet[index] === '}') {
      depth -= 1;
      if (depth === 0) return stylesheet.slice(openBrace + 1, index);
    }
  }
  assert.fail(`Unclosed ${marker}`);
}

test('mobile public layout stacks category cards without gating on reduced motion', () => {
  const mobile = mediaContents('(max-width: 700px)');
  const reducedMotion = mediaContents('(prefers-reduced-motion: reduce)');

  assert.match(mobile, /\.public-category-grid\s*{[^}]*grid-template-columns:\s*1fr/s);
  assert.match(mobile, /\.public-category-card__body[\s\S]*flex-direction:\s*column/);
  assert.match(mobile, /\.public-site\s*{[^}]*width:\s*min\(100% - 2rem/s);
  assert.match(
    stylesheet,
    /\.public-category-card > \.category-image\s*{[^}]*aspect-ratio:\s*16\s*\/\s*9/s,
  );
  assert.doesNotMatch(stylesheet, /\.public-category-card > \.category-image--placeholder\s*{/);
  assert.doesNotMatch(reducedMotion, /@media\s*\(max-width:\s*700px\)/);
});

test('mobile workspace navigation becomes a bounded drawer with a visible menu control', () => {
  const tablet = mediaContents('(max-width: 880px)');

  assert.match(tablet, /\.app-sidebar\s*{[^}]*position:\s*fixed/s);
  assert.match(tablet, /\.app-sidebar\s*{[^}]*width:\s*min\(84vw,\s*280px\)/s);
  assert.match(tablet, /\.sidebar-close,\s*\.mobile-menu-toggle\s*{[^}]*display:\s*inline-flex/s);
  assert.match(tablet, /\.sidebar-backdrop\s*{[^}]*position:\s*fixed/s);
});

test('workspace navigation remains scoped to each authenticated role', () => {
  for (const role of ['OWNER', 'EMPLOYEE', 'CUSTOMER']) {
    assert.equal(roleNavigation[role][0].to, dashboardPathByRole[role]);
    assert.ok(roleNavigation[role].every((item) => item.to.startsWith(dashboardPathByRole[role]) || item.to === '/profile'));
  }
  assert.ok(roleNavigation.OWNER.some((item) => item.to === '/owner/reports'));
  assert.ok(!roleNavigation.EMPLOYEE.some((item) => item.to.startsWith('/owner/')));
  assert.ok(!roleNavigation.CUSTOMER.some((item) => item.to.startsWith('/employee/') || item.to.startsWith('/owner/')));
});

test('narrow layouts keep forms, tables, and charts within their containers', () => {
  const mobile = mediaContents('(max-width: 680px)');

  assert.match(stylesheet, /\.input\s*{[^}]*width:\s*100%/s);
  assert.match(mobile, /\.management-form-grid,[\s\S]*grid-template-columns:\s*1fr/);
  assert.match(mobile, /\.confirm-action\s*{[^}]*align-items:\s*flex-start/s);
  assert.match(mobile, /\.management-table\s*{[^}]*min-width:\s*0/s);
  assert.match(stylesheet, /\.table-scroll\s*{[^}]*max-width:\s*100%;[^}]*overflow-x:\s*auto/s);
  assert.match(stylesheet, /\.sales-chart\s*{[^}]*width:\s*100%;[^}]*min-width:\s*0/s);
  assert.match(
    stylesheet,
    /\.sales-chart__plot\s*{[^}]*width:\s*100%;[^}]*min-width:\s*0;[^}]*overflow-x:\s*auto/s,
  );
  assert.match(mobile, /\.category-revenue-chart\s*{[^}]*grid-template-columns:\s*1fr/s);
  assert.match(
    stylesheet,
    /@media \(max-width: 680px\)\s*{\s*\.button--small\s*{\s*min-height:\s*2\.75rem/s,
  );
});
