import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  validateActiveSessionFilters,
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
  assert.equal(
    validateSessionStart({
      stationId: 'station-1',
      guestName: ' Guest ',
      guestContact: ' phone ',
      estimatedEndAt: estimate,
    }).guestName,
    'Guest',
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
  assertBadRequest(() =>
    validateSessionHistoryFilters({
      from: '2030-01-02T10:00:00Z',
      to: '2030-01-01T10:00:00Z',
    }),
  );
});
