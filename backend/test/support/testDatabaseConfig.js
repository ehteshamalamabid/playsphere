import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
dotenv.config({ path: path.join(backendDirectory, '.env.test') });

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error(
    'Integration tests require TEST_DATABASE_URL targeting playsphere_phase7_test; configure backend/.env.test or the environment.',
  );
}

let parsedUrl;
try {
  parsedUrl = new URL(testDatabaseUrl);
} catch {
  throw new Error('TEST_DATABASE_URL must be a valid PostgreSQL connection URL.');
}

const configuredDatabase = decodeURIComponent(parsedUrl.pathname.replace(/^\//, ''));
if (!['postgres:', 'postgresql:'].includes(parsedUrl.protocol) ||
  configuredDatabase !== 'playsphere_phase7_test') {
  throw new Error(
    'TEST_DATABASE_URL must target the playsphere_phase7_test PostgreSQL database.',
  );
}
const expectedHost = process.env.TEST_DATABASE_HOST;
if (!expectedHost || parsedUrl.hostname.toLowerCase() !== expectedHost.trim().toLowerCase()) {
  throw new Error(
    'TEST_DATABASE_URL host must exactly match the explicitly configured TEST_DATABASE_HOST.',
  );
}

process.env.DATABASE_URL = parsedUrl.toString();

export const expectedTestDatabase = 'playsphere_phase7_test';
