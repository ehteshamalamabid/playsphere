import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dhakaDateTimeInputToIso,
  formatDhakaDateTimeInput,
  getReservationIntervalErrors,
} from '../src/utils/cafeDateTime.js';

test('Dhaka local input converts to the correct UTC instant', () => {
  assert.equal(
    dhakaDateTimeInputToIso('2025-01-15T12:00'),
    '2025-01-15T06:00:00.000Z',
  );
  assert.equal(
    formatDhakaDateTimeInput('2025-01-15T06:00:00.000Z'),
    '2025-01-15T12:00',
  );
});

test('Dhaka input rejects invalid calendar dates and clock values', () => {
  assert.equal(dhakaDateTimeInputToIso('2025-02-31T12:00'), null);
  assert.equal(dhakaDateTimeInputToIso('2025-01-15T24:00'), null);
  assert.equal(dhakaDateTimeInputToIso('2025-01-15T12:60'), null);
  assert.equal(dhakaDateTimeInputToIso('2025-01-15'), null);
});

test('reservation interval enforces future start and 30-minute to 5-hour limits', () => {
  const now = Date.parse('2025-01-15T05:00:00.000Z');
  assert.deepEqual(
    getReservationIntervalErrors('2025-01-15T12:00', '2025-01-15T12:30', now),
    {},
  );
  assert.equal(
    getReservationIntervalErrors('2025-01-15T12:00', '2025-01-15T12:29', now).endAt,
    'Reservation duration must be between 30 minutes and 5 hours.',
  );
  assert.equal(
    getReservationIntervalErrors('2025-01-15T12:00', '2025-01-15T17:01', now).endAt,
    'Reservation duration must be between 30 minutes and 5 hours.',
  );
  assert.equal(
    getReservationIntervalErrors('2025-01-15T10:00', '2025-01-15T10:30', now).startAt,
    'Start time must be in the future.',
  );
});
