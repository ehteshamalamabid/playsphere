import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expectedTestDatabase } from './support/testDatabaseConfig.js';

if (expectedTestDatabase !== 'playsphere_phase7_test') {
  throw new Error('Refusing to run tests without the approved PostgreSQL test database.');
}

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const selectedTests = process.argv.slice(2);
const testFiles = selectedTests.length
  ? selectedTests
  : readdirSync(testDirectory)
      .filter((file) => file.endsWith('.test.js'))
      .map((file) => path.join(testDirectory, file));

const result = spawnSync(
  process.execPath,
  ['--test', '--test-concurrency=1', ...testFiles],
  { stdio: 'inherit', env: process.env },
);

if (result.error) {
  console.error('Failed to start the Node.js test runner:', result.error.message);
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}
