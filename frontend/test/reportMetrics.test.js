import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOperationalReport } from '../src/utils/reportMetrics.js';

const now = Date.parse('2025-03-20T12:00:00.000Z');
const recentDate = '2025-03-19T12:00:00.000Z';

test('operational report includes only verified payments and processed refunds in totals', () => {
  const report = buildOperationalReport({
    payments: [
      { amount: '100.00', method: 'CASH', verificationStatus: 'VERIFIED', createdAt: recentDate },
      { amount: '25.00', method: 'BKASH', verificationStatus: 'PENDING', createdAt: recentDate },
      { amount: '10.00', method: 'CARD', verificationStatus: 'LATE_MANUAL_HANDLING', createdAt: recentDate },
      { amount: '50.00', method: 'CARD', verificationStatus: 'REJECTED', createdAt: recentDate },
    ],
    refunds: [
      { amount: '20.00', method: 'CASH', status: 'PROCESSED', createdAt: recentDate },
      { amount: '5.00', method: 'CARD', status: 'PENDING', createdAt: recentDate },
    ],
    sessions: [],
    reservations: [],
  }, '30', now);

  assert.equal(report.grossVerified, 100);
  assert.equal(report.refunded, 20);
  assert.equal(report.pending.length, 2);
  assert.deepEqual(report.paymentMethods.map(([method]) => method), ['CASH']);
  assert.deepEqual(report.refundMethods.map(([method]) => method), ['CASH']);
});

test('operational report honors the selected date window and confirmed upcoming status', () => {
  const report = buildOperationalReport({
    payments: [
      { amount: '40.00', method: 'CARD', verificationStatus: 'VERIFIED', createdAt: recentDate },
      { amount: '70.00', method: 'CASH', verificationStatus: 'VERIFIED', createdAt: '2025-02-01T12:00:00.000Z' },
    ],
    refunds: [],
    sessions: [
      { status: 'COMPLETED', endAt: recentDate },
      { status: 'COMPLETED', endAt: '2025-02-01T12:00:00.000Z' },
    ],
    reservations: [
      { status: 'COMPLETED', startAt: '2025-03-15T12:00:00.000Z' },
      { status: 'CONFIRMED', startAt: '2025-03-21T12:00:00.000Z' },
      { status: 'CANCELLED', startAt: '2025-03-22T12:00:00.000Z' },
      { status: 'CONFIRMED', startAt: '2025-02-01T12:00:00.000Z' },
    ],
  }, '30', now);

  assert.equal(report.grossVerified, 40);
  assert.equal(report.sessions.length, 1);
  assert.equal(report.reservations.length, 1);
  assert.equal(report.upcomingReservations.length, 1);
});
