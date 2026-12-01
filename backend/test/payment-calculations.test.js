import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { test } from 'node:test';
import {
  calculatePaymentSummary,
  reservationAdvance,
} from '../src/app/modules/payment/payment.calculations.js';

const allocation = (amount, verificationStatus = 'VERIFIED') => ({
  amount: new Prisma.Decimal(amount),
  payment: { verificationStatus },
});

test('reservation advance uses thirty percent of the locked estimate at two-decimal precision', () => {
  assert.equal(reservationAdvance(new Prisma.Decimal('90.00')).toFixed(2), '27.00');
  assert.equal(reservationAdvance(new Prisma.Decimal('10.01')).toFixed(2), '3.00');
});

test('outstanding and aggregate status reflect multiple verified partial payments', () => {
  const summary = calculatePaymentSummary(
    '100.00',
    [allocation('30.00'), allocation('20.00'), allocation('50.00', 'PENDING')],
  );
  assert.equal(summary.allocated.toFixed(2), '50.00');
  assert.equal(summary.outstanding.toFixed(2), '50.00');
  assert.equal(summary.status, 'PARTIALLY_PAID');
});

test('fully allocated payments settle the bill', () => {
  const summary = calculatePaymentSummary('50.00', [allocation('30.00'), allocation('20.00')]);
  assert.equal(summary.outstanding.toFixed(2), '0.00');
  assert.equal(summary.status, 'PAID');
});

test('partial and full refunds update aggregate status and outstanding balance', () => {
  const partialRefund = calculatePaymentSummary(
    '100.00',
    [allocation('100.00')],
    [{ amount: new Prisma.Decimal('25.00'), status: 'PROCESSED' }],
  );
  assert.equal(partialRefund.outstanding.toFixed(2), '25.00');
  assert.equal(partialRefund.status, 'PARTIALLY_REFUNDED');

  const fullRefund = calculatePaymentSummary(
    '100.00',
    [allocation('100.00')],
    [{ amount: new Prisma.Decimal('100.00'), status: 'PROCESSED' }],
  );
  assert.equal(fullRefund.outstanding.toFixed(2), '100.00');
  assert.equal(fullRefund.status, 'REFUNDED');
});
