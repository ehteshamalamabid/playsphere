import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  validateAvailabilityQuery,
  validateReservationCreate,
  validateReservationFilters,
} from '../src/app/modules/reservation/reservation.validations.js';
import { createReservationService } from '../src/app/modules/reservation/reservation.services.js';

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
    { ...slot(300), guestName: ' Guest ', guestContact: ' +880 1712-345678 ' },
    'EMPLOYEE',
  );
  assert.equal(guestReservation.guestName, 'Guest');
  assert.equal(guestReservation.guestContact, '+880 1712-345678');
  assert.equal(guestReservation.guestContactNormalized, '8801712345678');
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

  test('availability permits adjacent bookings and rejects partial or contained overlaps', async () => {
    const reservations = [
      {
        id: 'confirmed',
        stationId: 'station-1',
        status: 'CONFIRMED',
        startAt: new Date('2030-01-01T04:00:00.000Z'),
        endAt: new Date('2030-01-01T05:00:00.000Z'),
      },
      {
        id: 'cancelled',
        stationId: 'station-1',
        status: 'CANCELLED',
        startAt: new Date('2030-01-01T05:00:00.000Z'),
        endAt: new Date('2030-01-01T06:00:00.000Z'),
      },
      {
        id: 'no-show',
        stationId: 'station-1',
        status: 'NO_SHOW',
        startAt: new Date('2030-01-01T06:00:00.000Z'),
        endAt: new Date('2030-01-01T07:00:00.000Z'),
      },
    ];
    const prisma = {
      $transaction: (callback) => callback(prisma),
      async $queryRaw(query) {
        if (Array.isArray(query)) {
          const sql = query.join('');
          if (sql.includes('to_regclass')) return [{ ready: true }];
          if (sql.includes('FROM "ReservationHold"')) return [];
        }
        return [{ ready: true }];
      },
      businessHours: {
        async findUnique() {
          return { opensAt: '00:00', closesAt: '23:59' };
        },
      },
      station: {
        async findUnique() {
          return { id: 'station-1', status: 'AVAILABLE' };
        },
      },
      reservation: {
        async findFirst({ where }) {
          assert.equal(where.status, 'CONFIRMED');
          return reservations.find((reservation) =>
            reservation.stationId === where.stationId &&
            reservation.status === where.status &&
            reservation.startAt < where.startAt.lt &&
            reservation.endAt > where.endAt.gt,
          ) ?? null;
        },
      },
      reservationHold: {
        async findFirst() {
          return null;
        },
      },
    };
    const service = createReservationService(prisma, {});
    const availability = (startAt, endAt) => service.checkAvailability({
      stationId: 'station-1',
      startAt: new Date(startAt),
      endAt: new Date(endAt),
    });

    assert.deepEqual(await availability('2030-01-01T05:00:00Z', '2030-01-01T06:00:00Z'), {
      available: true,
    });
    assert.deepEqual(await availability('2030-01-01T04:30:00Z', '2030-01-01T05:30:00Z'), {
      available: false,
      reason: 'RESERVATION_CONFLICT',
    });
    assert.deepEqual(await availability('2030-01-01T04:15:00Z', '2030-01-01T04:45:00Z'), {
      available: false,
      reason: 'RESERVATION_CONFLICT',
    });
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
