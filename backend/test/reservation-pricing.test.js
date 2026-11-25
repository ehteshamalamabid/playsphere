import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { test } from 'node:test';
import { calculateReservationEstimatedCost } from '../src/app/modules/reservation/reservation.pricing.js';

test('reservation estimated cost uses decimal rate and exact duration', () => {
  const startAt = new Date('2026-11-25T10:00:00.000Z');
  const endAt = new Date('2026-11-25T10:45:00.000Z');

  assert.equal(
    calculateReservationEstimatedCost(
      new Prisma.Decimal('120.00'),
      startAt,
      endAt,
    ).toFixed(2),
    '90.00',
  );
  assert.equal(
    calculateReservationEstimatedCost(
      new Prisma.Decimal('10.00'),
      startAt,
      endAt,
    ).toFixed(2),
    '7.50',
  );
});

test('reservation estimated cost rejects invalid rates and intervals', () => {
  const startAt = new Date('2026-11-25T10:00:00.000Z');
  const endAt = new Date('2026-11-25T10:45:00.000Z');

  assert.throws(
    () =>
      calculateReservationEstimatedCost(
        new Prisma.Decimal('0'),
        startAt,
        endAt,
      ),
    /positive decimal/,
  );
  assert.throws(
    () =>
      calculateReservationEstimatedCost(
        new Prisma.Decimal('120'),
        endAt,
        startAt,
      ),
    /later than its start/,
  );
});
