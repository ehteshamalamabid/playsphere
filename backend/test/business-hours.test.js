import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertWithinBusinessHours,
  isWithinBusinessHours,
  validateBusinessHoursInput,
} from '../src/app/lib/businessHours.js';
import { validateGuestReservationCreate } from '../src/app/modules/reservation/reservation.validations.js';
import { createBusinessHoursService } from '../src/app/modules/businessHours/businessHours.service.js';

const hours = { opensAt: '09:00', closesAt: '23:00' };

test('business hours accept local boundary times and reject outside or overnight intervals', () => {
  assert.equal(isWithinBusinessHours(
    hours,
    new Date('2026-12-03T03:00:00.000Z'),
    new Date('2026-12-03T17:00:00.000Z'),
  ), true);
  assert.equal(isWithinBusinessHours(
    hours,
    new Date('2026-12-03T02:59:00.000Z'),
    new Date('2026-12-03T03:30:00.000Z'),
  ), false);
  assert.equal(isWithinBusinessHours(
    hours,
    new Date('2026-12-03T16:30:00.000Z'),
    new Date('2026-12-03T17:01:00.000Z'),
  ), false);
  assert.equal(isWithinBusinessHours(
    hours,
    new Date('2026-12-03T17:00:00.000Z'),
    new Date('2026-12-03T18:00:00.000Z'),
  ), false);
  assert.equal(isWithinBusinessHours(null, new Date(), new Date()), false);
});

test('owner business-hours input enforces 24-hour HH:mm and same-day opening before closing', () => {
  assert.deepEqual(validateBusinessHoursInput(hours), hours);
  for (const invalid of [
    { opensAt: '9:00', closesAt: '23:00' },
    { opensAt: '23:00', closesAt: '09:00' },
    { opensAt: '08:00', closesAt: '08:00' },
    { opensAt: '08:00', closesAt: '24:00' },
    { opensAt: '08:00', closesAt: '20:00', timezone: 'UTC' },
  ]) {
    assert.throws(() => validateBusinessHoursInput(invalid), { statusCode: 400 });
  }
});

test('business-hours settings persist through create and update upserts', async () => {
  let saved = null;
  const service = createBusinessHoursService({
    businessHours: {
      async findUnique({ where }) {
        assert.deepEqual(where, { id: 'cafe' });
        return saved;
      },
      async upsert(input) {
        saved = {
          id: input.create.id,
          ...(saved || input.create),
          ...input.update,
        };
        return saved;
      },
    },
  });
  assert.equal(await service.get(), null);
  assert.deepEqual(await service.save(hours), { id: 'cafe', ...hours });
  assert.deepEqual(await service.save({ opensAt: '10:00', closesAt: '22:00' }), {
    id: 'cafe',
    opensAt: '10:00',
    closesAt: '22:00',
  });
});

test('backend business-hours validation rejects missing configuration and outside-hour bookings', async () => {
  const startAt = new Date('2026-12-03T02:59:00.000Z');
  const endAt = new Date('2026-12-03T03:30:00.000Z');
  await assert.rejects(
    assertWithinBusinessHours({
      businessHours: { async findUnique() { return null; } },
    }, startAt, endAt),
    { statusCode: 409, message: /not configured/ },
  );
  await assert.rejects(
    assertWithinBusinessHours({
      businessHours: { async findUnique() { return hours; } },
    }, startAt, endAt),
    { statusCode: 409, message: /within café hours/ },
  );
});

test('guest reservations require a name and a valid phone contact', () => {
  const base = {
    stationId: 'station-1',
    startAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    endAt: new Date(Date.now() + 90 * 60 * 1000).toISOString(),
  };
  assert.throws(() => validateGuestReservationCreate(base), { statusCode: 400 });
  assert.throws(() => validateGuestReservationCreate({
    ...base,
    guestName: 'Guest',
    guestContact: 'not a number',
  }), { statusCode: 400 });
  const guest = validateGuestReservationCreate({
    ...base,
    guestName: ' Guest ',
    guestContact: '+880 1712-345678',
  });
  assert.equal(guest.guestName, 'Guest');
  assert.equal(guest.guestContact, '+880 1712-345678');
  assert.equal('customerId' in guest, false);
});
