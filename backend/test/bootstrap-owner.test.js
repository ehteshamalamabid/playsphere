import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import {
  createOwnerAccount,
  formatBootstrapFailure,
  getOwnerConfiguration,
} from '../src/scripts/bootstrap-owner.js';
import { verifyPassword } from '../src/app/utils/password.js';

const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makePrisma({ owner = null, account = null } = {}) {
  const calls = { lock: 0, rawQueries: 0, creates: [] };
  const transaction = {
    async $queryRaw() {
      calls.rawQueries += 1;
      throw new Error('The advisory lock must not use $queryRaw.');
    },
    async $executeRaw() {
      calls.lock += 1;
      return 1;
    },
    user: {
      async findFirst() {
        return owner;
      },
      async findUnique() {
        return account;
      },
      async create({ data, select }) {
        calls.creates.push({ data, select });
        return { id: 'created-owner-id' };
      },
    },
  };
  return {
    calls,
    prisma: {
      async $transaction(callback) {
        return callback(transaction);
      },
    },
  };
}

test('Owner bootstrap uses the authentication password hash and OWNER enum value', async () => {
  const { calls, prisma } = makePrisma();
  const password = randomBytes(32).toString('base64url');

  const result = await createOwnerAccount(prisma, {
    name: 'Owner Test',
    email: 'owner-test@example.invalid',
    password,
  });

  assert.deepEqual(result, { id: 'created-owner-id' });
  assert.equal(calls.lock, 1);
  assert.equal(calls.rawQueries, 0);
  assert.equal(calls.creates.length, 1);
  assert.equal(calls.creates[0].data.role, 'OWNER');
  assert.equal(calls.creates[0].data.status, 'ACTIVE');
  assert.notEqual(calls.creates[0].data.passwordHash, password);
  assert.equal(await verifyPassword(password, calls.creates[0].data.passwordHash), true);
});

test('Owner bootstrap reports Prisma adapter diagnostics without leaking credentials', () => {
  const diagnostic = formatBootstrapFailure(
    {
      code: 'P2010',
      meta: {
        driverAdapterError: {
          cause: {
            kind: 'UnsupportedNativeDataType',
            type: 'void',
          },
        },
      },
    },
    {
      DATABASE_URL: 'postgresql://db-user:db-password@localhost:5432/Playsphereai',
      OWNER_PASSWORD: 'owner-password-secret',
      JWT_SECRET: 'jwt-secret-value',
    },
  );

  assert.match(diagnostic, /Prisma P2010/);
  assert.match(diagnostic, /PostgreSQL SQLSTATE unavailable/);
  assert.match(diagnostic, /UnsupportedNativeDataType \(void\)/);
  assert.doesNotMatch(diagnostic, /db-password|owner-password-secret|jwt-secret-value/);
  assert.doesNotMatch(diagnostic, /postgresql:\/\//);
});

test('Owner bootstrap includes sanitized PostgreSQL SQLSTATE and error message', () => {
  const diagnostic = formatBootstrapFailure(
    {
      code: 'P2010',
      meta: {
        driverAdapterError: {
          cause: {
            kind: 'postgres',
            code: '42501',
            message: 'permission denied; DATABASE_URL=postgresql://db-user:db-password@localhost/db password=hidden-secret DB_PASSWORD=service-secret',
          },
        },
      },
    },
    {
      DATABASE_URL: 'postgresql://db-user:db-password@localhost:5432/Playsphereai',
      OWNER_PASSWORD: 'owner-password-secret',
      JWT_SECRET: 'jwt-secret-value',
    },
  );

  assert.match(diagnostic, /PostgreSQL SQLSTATE 42501/);
  assert.match(diagnostic, /permission denied/);
  assert.doesNotMatch(diagnostic, /db-password|hidden-secret|service-secret|owner-password-secret|jwt-secret-value/);
  assert.doesNotMatch(diagnostic, /postgresql:\/\//);
});

test('Owner bootstrap refuses an existing Owner and duplicate email without updating it', async () => {
  const existingOwner = makePrisma({ owner: { id: 'existing-owner-id' } });
  await assert.rejects(
    createOwnerAccount(existingOwner.prisma, {
      name: 'Owner Test',
      email: 'owner-test@example.invalid',
      password: randomBytes(32).toString('base64url'),
    }),
    /An OWNER account already exists/,
  );
  assert.equal(existingOwner.calls.creates.length, 0);

  const existingAccount = makePrisma({ account: { id: 'existing-account-id' } });
  await assert.rejects(
    createOwnerAccount(existingAccount.prisma, {
      name: 'Owner Test',
      email: 'owner-test@example.invalid',
      password: randomBytes(32).toString('base64url'),
    }),
    /OWNER_EMAIL already exists/,
  );
  assert.equal(existingAccount.calls.creates.length, 0);
});

test('Owner bootstrap refuses the Phase 7 test database before connecting', () => {
  const password = randomBytes(32).toString('base64url');
  const connectionSecret = randomBytes(24).toString('hex');
  const result = spawnSync(process.execPath, ['src/scripts/bootstrap-owner.js'], {
    cwd: backendDirectory,
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'development',
      DATABASE_URL: `postgresql://bootstrap:${connectionSecret}@127.0.0.1:5432/playsphere_phase7_test`,
      OWNER_EMAIL: 'owner-test@example.invalid',
      OWNER_PASSWORD: password,
    },
  });
  const output = `${result.stdout}${result.stderr}`;

  assert.equal(result.status, 1);
  assert.match(output, /forbidden test database "playsphere_phase7_test"/);
  assert.equal(output.includes(password), false);
  assert.equal(output.includes(connectionSecret), false);
});

test('Owner bootstrap requires development mode and validated owner credentials', () => {
  const baseEnvironment = {
    DATABASE_URL: 'postgresql://bootstrap@localhost:5432/Playsphereai',
    OWNER_EMAIL: 'owner-test@example.invalid',
    OWNER_PASSWORD: randomBytes(32).toString('base64url'),
  };

  assert.throws(
    () => getOwnerConfiguration({ ...baseEnvironment, NODE_ENV: 'production' }),
    /restricted to NODE_ENV=development/,
  );
  assert.throws(
    () => getOwnerConfiguration({
      ...baseEnvironment,
      OWNER_PASSWORD: undefined,
      NODE_ENV: 'development',
    }),
    /Set OWNER_EMAIL and OWNER_PASSWORD/,
  );
  assert.throws(
    () => getOwnerConfiguration({
      ...baseEnvironment,
      DATABASE_URL: 'postgresql://bootstrap@localhost:5432/another_database',
      NODE_ENV: 'development',
    }),
    /only the "Playsphereai" database is allowed/,
  );
});
