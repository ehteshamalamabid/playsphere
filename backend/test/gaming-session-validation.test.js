import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  validateActiveSessionFilters,
  validateCompletedSessionFilters,
  validateEstimateUpdate,
  validateSessionHistoryFilters,
  validateSessionStart,
} from '../src/app/modules/gamingSession/gamingSession.validations.js';

function futureTimestamp(minutes = 60) {
  return new Date(Date.now() + minutes * 60 * 1000).toISOString();
}

function assertBadRequest(action) {
  assert.throws(action, (error) => error.statusCode === 400);
}

test('session start validates registered, guest, and reservation identities', () => {
  const estimate = futureTimestamp();
  assert.equal(
    validateSessionStart({
      stationId: 'station-1',
      customerId: 'customer-1',
      estimatedEndAt: estimate,
    }).customerId,
    'customer-1',
  );
  assert.deepEqual(
    validateSessionStart({
      stationId: 'station-1',
      guestName: ' Guest ',
      guestContact: ' 01712-345678 ',
      estimatedEndAt: estimate,
    }),
    {
      stationId: 'station-1',
      estimatedEndAt: new Date(estimate),
      guestName: 'Guest',
      guestContact: '01712-345678',
      guestContactNormalized: '8801712345678',
    },
  );
  assert.equal(
    validateSessionStart({
      stationId: 'station-1',
      reservationId: 'reservation-1',
      estimatedEndAt: estimate,
    }).reservationId,
    'reservation-1',
  );
});

test('session input rejects missing or conflicting identity and invalid estimates', () => {
  const estimate = futureTimestamp();
  assertBadRequest(() =>
    validateSessionStart({ stationId: 'station-1', estimatedEndAt: estimate }),
  );
  assertBadRequest(() =>
    validateSessionStart({
      stationId: 'station-1',
      guestContact: 'phone',
      estimatedEndAt: estimate,
    }),
  );
  assertBadRequest(() =>
    validateSessionStart({
      stationId: 'station-1',
      customerId: 'customer-1',
      guestName: 'Guest',
      estimatedEndAt: estimate,
    }),
  );
  assertBadRequest(() =>
    validateSessionStart({
      stationId: 'station-1',
      customerId: 'customer-1',
      estimatedEndAt: '2030-01-01T10:00:00',
    }),
  );
  assertBadRequest(() =>
    validateSessionStart({
      stationId: 'station-1',
      customerId: 'customer-1',
      estimatedEndAt: new Date(Date.now() - 60_000).toISOString(),
    }),
  );
});

test('estimate updates and history filters validate UTC timestamps and IDs', () => {
  const estimate = futureTimestamp();
  assert.equal(
    validateEstimateUpdate({ estimatedEndAt: estimate }).estimatedEndAt.toISOString(),
    estimate,
  );
  assert.deepEqual(validateActiveSessionFilters({ stationId: 'station-1' }), {
    stationId: 'station-1',
  });

  test('completed-session filters validate cafe-local dates, search, and bounded pagination', () => {
    const filters = validateCompletedSessionFilters({
      search: '  Guest  ',
      fromDate: '2026-03-10',
      toDate: '2026-03-10',
      page: '2',
      pageSize: '10',
    });
    assert.equal(filters.page, 2);
    assert.equal(filters.pageSize, 10);
    assert.deepEqual(filters.where.endAt, {
      gte: new Date('2026-03-09T18:00:00.000Z'),
      lt: new Date('2026-03-10T18:00:00.000Z'),
    });
    assert.equal(filters.where.OR[0].guestName.contains, 'Guest');
    assert.equal(filters.where.OR[1].customer.is.name.contains, 'Guest');

    assertBadRequest(() => validateCompletedSessionFilters({ fromDate: '2026-02-30' }));
    assertBadRequest(() => validateCompletedSessionFilters({ page: '0' }));
    assertBadRequest(() => validateCompletedSessionFilters({ pageSize: '51' }));
    assertBadRequest(() => validateCompletedSessionFilters({
      fromDate: '2026-03-11',
      toDate: '2026-03-10',
    }));
  });
  assert.deepEqual(
    validateSessionHistoryFilters({
      customerId: 'customer-1',
      from: '2030-01-01T10:00:00Z',
      to: '2030-01-02T10:00:00Z',
    }),
    {
      customerId: 'customer-1',
      endAt: {
        gte: new Date('2030-01-01T10:00:00Z'),
        lte: new Date('2030-01-02T10:00:00Z'),
      },
    },
  );
  assert.equal(validateSessionHistoryFilters({ limit: '5' }).limit, 5);
  assertBadRequest(() => validateSessionHistoryFilters({ limit: '0' }));
  assertBadRequest(() => validateSessionHistoryFilters({ limit: '51' }));
  assertBadRequest(() =>
    validateSessionHistoryFilters({
      from: '2030-01-02T10:00:00Z',
      to: '2030-01-01T10:00:00Z',
    }),
  );
});
