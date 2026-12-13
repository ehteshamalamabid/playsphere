import assert from 'node:assert/strict';
import { test } from 'node:test';
import { configureIntegrationBusinessHours } from './support/businessHoursFixture.js';

test('integration business-hours fixture restores a pre-existing record', async () => {
  const original = {
    id: 'cafe',
    opensAt: '08:00',
    closesAt: '22:00',
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  let record = { ...original };
  const prisma = {
    businessHours: {
      async findUnique() {
        return record;
      },
      async upsert({ create, update }) {
        record = { ...(record || create), ...update };
        return record;
      },
      async deleteMany() {
        record = null;
      },
    },
  };

  const restore = await configureIntegrationBusinessHours(prisma);
  assert.equal(record.opensAt, '00:00');
  assert.equal(record.closesAt, '23:59');
  await restore();
  assert.deepEqual(record, original);
});

test('integration business-hours fixture removes its record when none existed', async () => {
  let record = null;
  const prisma = {
    businessHours: {
      async findUnique() {
        return record;
      },
      async upsert({ create, update }) {
        record = { ...(record || create), ...update };
        return record;
      },
      async deleteMany() {
        record = null;
      },
    },
  };

  const restore = await configureIntegrationBusinessHours(prisma);
  assert.deepEqual(
    { opensAt: record.opensAt, closesAt: record.closesAt },
    { opensAt: '00:00', closesAt: '23:59' },
  );
  await restore();
  assert.equal(record, null);
});
