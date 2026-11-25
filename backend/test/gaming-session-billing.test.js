import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { test } from 'node:test';
import { calculateSessionAmounts } from '../src/app/modules/gamingSession/gamingSession.billing.js';

function amounts(durationMilliseconds, rate) {
  return calculateSessionAmounts(
    new Date(0),
    new Date(durationMilliseconds),
    new Prisma.Decimal(rate),
  );
}

test('session charge uses exact elapsed time and the snapshotted decimal rate', () => {
  const result = amounts(45 * 60 * 1000, '120.00');
  assert.equal(result.durationMinutes.toFixed(6), '45.000000');
  assert.equal(result.totalCharge.toFixed(2), '90.00');
});

test('fractional minutes are prorated and only the final charge is rounded', () => {
  const halfMinute = amounts(30 * 1000, '120.00');
  assert.equal(halfMinute.durationMinutes.toFixed(6), '0.500000');
  assert.equal(halfMinute.totalCharge.toFixed(2), '1.00');

  const repeatingRate = amounts(60 * 1000, '100.00');
  assert.equal(repeatingRate.totalCharge.toFixed(2), '1.67');
});

test('there is no minimum charge for a short session', () => {
  const shortSession = amounts(1, '120.00');
  assert.equal(shortSession.durationMinutes.toFixed(6), '0.000017');
  assert.equal(shortSession.totalCharge.toFixed(2), '0.00');
});

test('billing rejects non-positive elapsed time and invalid rates', () => {
  assert.throws(
    () => calculateSessionAmounts(new Date(0), new Date(0), new Prisma.Decimal('120')),
    RangeError,
  );
  assert.throws(
    () => calculateSessionAmounts(new Date(0), new Date(1000), new Prisma.Decimal('0')),
    RangeError,
  );
});
