import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { test } from 'node:test';
import {
  calculateSessionAmounts,
  getBillableBlocks,
} from '../src/app/modules/gamingSession/gamingSession.billing.js';

function amounts(durationMilliseconds, rate) {
  return calculateSessionAmounts(
    new Date(0),
    new Date(durationMilliseconds),
    new Prisma.Decimal(rate),
  );
}

test('session charge uses 30-minute blocks and the snapshotted decimal rate', () => {
  const result = amounts(45 * 60 * 1000, '120.00');
  assert.equal(result.durationMinutes.toFixed(6), '45.000000');
  assert.equal(result.billableBlocks, 2);
  assert.equal(result.calculatedCharge.toFixed(2), '120.00');
  assert.equal(result.totalCharge.toFixed(2), '120.00');
});

test('30-minute block boundaries round up and zero elapsed time has no billable blocks', () => {
  const minute = 60 * 1000;
  assert.equal(getBillableBlocks(new Date(0), new Date(0)), 0);
  for (const [minutes, blocks] of [[1, 1], [29, 1], [30, 1], [31, 2], [59, 2], [60, 2]]) {
    assert.equal(getBillableBlocks(new Date(0), new Date(minutes * minute)), blocks);
  }
});

test('final session amount rounds down once to the nearest lower BDT 5', () => {
  const twelveFifty = amounts(1, '25.00');
  assert.equal(twelveFifty.calculatedCharge.toFixed(2), '12.50');
  assert.equal(twelveFifty.totalCharge.toFixed(2), '10.00');
  const eighteen = amounts(1, '36.00');
  assert.equal(eighteen.calculatedCharge.toFixed(2), '18.00');
  assert.equal(eighteen.totalCharge.toFixed(2), '15.00');
});

test('projected billing uses the larger of actual and estimated end blocks', () => {
  const result = calculateSessionAmounts(
    new Date(0),
    new Date(31 * 60 * 1000),
    new Prisma.Decimal('120'),
    new Date(91 * 60 * 1000),
  );
  assert.equal(result.actualBlocks, 2);
  assert.equal(result.estimatedBlocks, 4);
  assert.equal(result.billableBlocks, 4);
  assert.equal(result.chargeBasis, 'ESTIMATED');
  assert.equal(result.totalCharge.toFixed(2), '240.00');
});

test('absent estimate uses actual end time and billing rounds final amount down', () => {
  const halfMinute = amounts(30 * 1000, '120.00');
  assert.equal(halfMinute.durationMinutes.toFixed(6), '0.500000');
  assert.equal(halfMinute.totalCharge.toFixed(2), '60.00');

  const repeatingRate = amounts(60 * 1000, '100.00');
  assert.equal(repeatingRate.calculatedCharge.toFixed(2), '50.00');
  assert.equal(repeatingRate.totalCharge.toFixed(2), '50.00');
});

test('a positive fraction of a minute bills one 30-minute block', () => {
  const shortSession = amounts(1, '120.00');
  assert.equal(shortSession.durationMinutes.toFixed(6), '0.000017');
  assert.equal(shortSession.billableBlocks, 1);
  assert.equal(shortSession.totalCharge.toFixed(2), '60.00');
});

test('zero duration has zero charge and negative duration or invalid rates are rejected', () => {
  const zero = calculateSessionAmounts(new Date(0), new Date(0), new Prisma.Decimal('120'));
  assert.equal(zero.billableBlocks, 0);
  assert.equal(zero.totalCharge.toFixed(2), '0.00');
  assert.throws(
    () => calculateSessionAmounts(new Date(1), new Date(0), new Prisma.Decimal('120')),
    RangeError,
  );
  assert.throws(
    () => calculateSessionAmounts(new Date(0), new Date(1000), new Prisma.Decimal('0')),
    RangeError,
  );
});
