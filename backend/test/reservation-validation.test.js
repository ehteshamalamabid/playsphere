import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  validateAvailabilityQuery,
  validateReservationCreate,
  validateReservationFilters,
} from '../src/app/modules/reservation/reservation.validations.js';

function slot(durationMinutes, startAt = new Date(Date.now() + 60 * 60 * 1000)) {
  return {
    stationId: 'station-1',
    startAt: startAt.toISOString(),
    endAt: new Date(startAt.getTime() + durationMinutes * 60 * 1000).toISOString(),
  };
}

test('reservation validation enforces identity, UTC offsets, status and duration rules', () => {
  const ownReservation = validateReservationCreate(slot(30), 'CUSTOMER');
  assert.equal(ownReservation.startAt instanceof Date, true);
  assert.equal(ownReservation.endAt.getTime() - ownReservation.startAt.getTime(), 30 * 60 * 1000);

  assert.throws(
    () => validateReservationCreate({ ...slot(30), customerId: 'customer-2' }, 'CUSTOMER'),
    { statusCode: 400 },
  );
  assert.throws(
    () =>
      validateReservationCreate(
        { ...slot(30), customerId: 'customer-2', guestName: 'Guest' },
        'EMPLOYEE',
      ),
    { statusCode: 400 },
  );
  assert.throws(
    () => validateReservationCreate({ ...slot(30), guestContact: 'contact' }, 'OWNER'),
    { statusCode: 400 },
  );

  const guestReservation = validateReservationCreate(
    { ...slot(300), guestName: ' Guest ', guestContact: ' Contact ' },
    'EMPLOYEE',
  );
  assert.equal(guestReservation.guestName, 'Guest');
  assert.equal(guestReservation.guestContact, 'Contact');
  assert.equal('customerId' in guestReservation, false);

  const registeredReservation = validateReservationCreate(
    { ...slot(30), customerId: 'customer-2' },
    'OWNER',
  );
  assert.equal(registeredReservation.customerId, 'customer-2');

  assert.throws(
    () => validateReservationCreate(slot(29), 'CUSTOMER'),
    { statusCode: 400 },
  );
  assert.throws(
    () => validateReservationCreate(slot(301), 'CUSTOMER'),
    { statusCode: 400 },
  );
  const maximumDuration = validateReservationCreate(slot(300), 'CUSTOMER');
  assert.equal(
    maximumDuration.endAt.getTime() - maximumDuration.startAt.getTime(),
    5 * 60 * 60 * 1000,
  );
  assert.throws(
    () =>
      validateReservationCreate(
        {
          stationId: 'station-1',
          startAt: '2030-01-01T10:00:00Z',
          endAt: '2030-01-01T10:00:00Z',
        },
        'CUSTOMER',
      ),
    { statusCode: 400 },
  );
  assert.throws(
    () =>
      validateReservationCreate(
        {
          ...slot(30),
          startAt: new Date(Date.now() - 1000).toISOString(),
          endAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        },
        'CUSTOMER',
      ),
    { statusCode: 400 },
  );
  assert.throws(
    () =>
      validateReservationCreate(
        {
          stationId: 'station-1',
          startAt: '2028-02-31T10:00:00Z',
          endAt: '2028-02-31T10:30:00Z',
        },
        'CUSTOMER',
      ),
    { statusCode: 400 },
  );
  assert.throws(
    () =>
      validateReservationCreate(
        { stationId: 'station-1', startAt: '2030-01-01T10:00:00', endAt: '2030-01-01T10:30:00' },
        'CUSTOMER',
      ),
    { statusCode: 400 },
  );

  const localOffset = validateReservationCreate(
    {
      stationId: 'station-1',
      startAt: '2030-01-01T10:00:00+06:00',
      endAt: '2030-01-01T10:30:00+06:00',
    },
    'CUSTOMER',
  );
  assert.equal(localOffset.startAt.toISOString(), '2030-01-01T04:00:00.000Z');

  for (const status of ['CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW']) {
    assert.deepEqual(validateReservationFilters({ status }), { status });
  }
  assert.throws(() => validateReservationFilters({ status: 'PENDING' }), {
    statusCode: 400,
  });
  assert.equal(
    validateAvailabilityQuery({
      stationId: 'station-1',
      startAt: '2030-01-01T10:00:00+06:00',
      endAt: '2030-01-01T10:30:00+06:00',
    }).startAt.toISOString(),
    '2030-01-01T04:00:00.000Z',
  );
});
