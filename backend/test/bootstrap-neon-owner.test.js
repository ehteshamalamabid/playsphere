import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import {
  createNeonOwnerAccount,
  getNeonOwnerConfiguration,
} from '../src/scripts/bootstrap-neon-owner.js';
import { verifyPassword } from '../src/app/utils/password.js';

const environment = (overrides = {}) => ({
  DATABASE_URL: 'postgresql://bootstrap:secret@ep-demo-pooler.c-2.us-east-1.aws.neon.tech:5432/playsphere_demo?sslmode=require',
  NEON_OWNER_BOOTSTRAP_DATABASE: 'playsphere_demo',
  NEON_OWNER_BOOTSTRAP_HOST: 'ep-demo-pooler.c-2.us-east-1.aws.neon.tech',
  OWNER_NAME: 'Demo Owner',
  OWNER_EMAIL: 'owner@example.invalid',
  OWNER_PASSWORD: randomBytes(32).toString('base64url'),
  ...overrides,
});

function makePrisma({
  databaseName = 'playsphere_demo',
  serverAddress = '192.0.2.10',
  serverPort = 5432,
  tlsEnabled = true,
  owner = null,
  account = null,
} = {}) {
  const calls = { locks: 0, ownerChecks: 0, emailChecks: 0, creates: [] };
  const transaction = {
    async $queryRaw() {
      return [{
        database_name: databaseName,
        server_address: serverAddress,
        server_port: serverPort,
        tls_enabled: tlsEnabled,
      }];
    },
    async $executeRaw() {
      calls.locks += 1;
    },
    user: {
      async findFirst() {
        calls.ownerChecks += 1;
        return owner;
      },
      async findUnique() {
        calls.emailChecks += 1;
        return account;
      },
      async create({ data, select }) {
        calls.creates.push({ data, select });
        return { id: 'neon-owner-id' };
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

test('Neon Owner bootstrap requires an exact confirmed Neon host', () => {
  assert.throws(
    () => getNeonOwnerConfiguration(environment({
      NEON_OWNER_BOOTSTRAP_HOST: 'ep-other.c-2.us-east-1.aws.neon.tech',
    })),
    /NEON_OWNER_BOOTSTRAP_HOST must exactly match/,
  );
  assert.throws(
    () => getNeonOwnerConfiguration(environment({
      DATABASE_URL: 'postgresql://bootstrap:secret@localhost:5432/playsphere_demo?sslmode=require',
      NEON_OWNER_BOOTSTRAP_HOST: 'localhost',
    })),
    /confirmed host must be a Neon PostgreSQL hostname/,
  );
  assert.throws(
    () => getNeonOwnerConfiguration(environment({
      DATABASE_URL: 'postgresql://bootstrap:secret@ep-demo-pooler.c-2.us-east-1.aws.neon.tech:5432/playsphere_demo',
    })),
    /must require TLS/,
  );
});

test('Neon Owner bootstrap requires exact database-name confirmation', () => {
  assert.throws(
    () => getNeonOwnerConfiguration(environment({
      NEON_OWNER_BOOTSTRAP_DATABASE: 'playsphere_other',
    })),
    /NEON_OWNER_BOOTSTRAP_DATABASE must exactly match/,
  );
});

test('Neon Owner creation refuses a connected database or server mismatch before account checks', async () => {
  const { owner, target } = getNeonOwnerConfiguration(environment());

  const wrongDatabase = makePrisma({ databaseName: 'another_database' });
  await assert.rejects(
    createNeonOwnerAccount(wrongDatabase.prisma, owner, target),
    /Connected PostgreSQL database does not match/,
  );
  assert.equal(wrongDatabase.calls.ownerChecks, 0);

  const wrongServer = makePrisma({ serverAddress: null });
  await assert.rejects(
    createNeonOwnerAccount(wrongServer.prisma, owner, target),
    /server address is unavailable/,
  );
  assert.equal(wrongServer.calls.ownerChecks, 0);

  const unencrypted = makePrisma({ tlsEnabled: false });
  await assert.rejects(
    createNeonOwnerAccount(unencrypted.prisma, owner, target),
    /server address is unavailable/,
  );
  assert.equal(unencrypted.calls.ownerChecks, 0);
});

test('Neon Owner bootstrap refuses existing OWNER and duplicate email without updates', async () => {
  const { owner, target } = getNeonOwnerConfiguration(environment());
  const existingOwner = makePrisma({ owner: { id: 'owner-already-exists' } });
  await assert.rejects(
    createNeonOwnerAccount(existingOwner.prisma, owner, target),
    /An OWNER account already exists/,
  );
  assert.equal(existingOwner.calls.creates.length, 0);

  const duplicateEmail = makePrisma({ account: { id: 'same-email-account' } });
  await assert.rejects(
    createNeonOwnerAccount(duplicateEmail.prisma, owner, target),
    /OWNER_EMAIL already exists/,
  );
  assert.equal(duplicateEmail.calls.creates.length, 0);
});

test('Neon Owner bootstrap creates a bcrypt-hashed Owner under an advisory lock', async () => {
  const { owner, target } = getNeonOwnerConfiguration(environment());
  const { prisma, calls } = makePrisma();
  const result = await createNeonOwnerAccount(prisma, owner, target);

  assert.deepEqual(result, { id: 'neon-owner-id' });
  assert.equal(calls.locks, 1);
  assert.equal(calls.ownerChecks, 1);
  assert.equal(calls.emailChecks, 1);
  assert.equal(calls.creates.length, 1);
  assert.equal(calls.creates[0].data.role, 'OWNER');
  assert.equal(calls.creates[0].data.status, 'ACTIVE');
  assert.notEqual(calls.creates[0].data.passwordHash, owner.password);
  assert.equal(await verifyPassword(owner.password, calls.creates[0].data.passwordHash), true);
});
