import assert from 'node:assert/strict';
import test from 'node:test';
import { createPaymentService } from '../src/app/modules/payment/payment.services.js';

const actor = { id: 'employee-1', role: 'EMPLOYEE' };

function session(id, totalCharge, extra = {}) {
  return {
    id,
    totalCharge,
    reservation: null,
    appliedHourlyRate: '60.00',
    startAt: new Date('2026-12-01T10:00:00.000Z'),
    endAt: new Date('2026-12-01T11:00:00.000Z'),
    estimatedEndAt: null,
    actualBillableBlocks: 2,
    estimatedBillableBlocks: 2,
    billableBlocks: 2,
    calculatedCharge: totalCharge,
    ...extra,
  };
}

function createService(payments, calls = { transactions: 0, queries: 0 }) {
  const prisma = {
    async $transaction(callback) {
      calls.transactions += 1;
      return callback({
        async $queryRaw() {
          return [{ ready: true }];
        },
        payment: {
          async findMany(query) {
            calls.queries += 1;
            calls.paymentQuery = query;
            return payments;
          },
        },
      });
    },
  };
  return { service: createPaymentService(prisma), calls };
}

test('completed-session balances batch no-payment, full, partial, refund, and reservation-linked cases', async () => {
  const sessions = [
    session('none', '20.00', { guestName: 'Walk-in' }),
    session('full', '10.00', { customerId: 'customer-1' }),
    session('partial', '40.00'),
    session('refund-a', '40.00', {
      reservation: { id: 'reservation-a', status: 'COMPLETED' },
    }),
    session('refund-b', '60.00'),
  ];
  const payments = [
    {
      id: 'payment-full',
      allocations: [{ id: 'allocation-full', sessionId: 'full', reservationId: null, amount: '10.00' }],
      refunds: [],
    },
    {
      id: 'payment-partial',
      allocations: [{ id: 'allocation-partial', sessionId: 'partial', reservationId: null, amount: '15.00' }],
      refunds: [],
    },
    {
      id: 'payment-cross-session',
      allocations: [
        { id: 'allocation-a', sessionId: null, reservationId: 'reservation-a', amount: '40.00' },
        { id: 'allocation-b', sessionId: 'refund-b', reservationId: null, amount: '60.00' },
      ],
      refunds: [{ amount: '10.01', status: 'PROCESSED' }],
    },
  ];
  const { service, calls } = createService(payments);

  const summaries = await service.getSessionBalanceSummaries(actor, sessions);

  assert.deepEqual(calls, {
    transactions: 1,
    queries: 1,
    paymentQuery: {
      where: {
        verificationStatus: 'VERIFIED',
        allocations: {
          some: {
            OR: [
              { sessionId: { in: ['none', 'full', 'partial', 'refund-a', 'refund-b'] } },
              { reservationId: { in: ['reservation-a'] } },
            ],
          },
        },
      },
      select: {
        id: true,
        allocations: {
          orderBy: { id: 'asc' },
          select: {
            id: true,
            sessionId: true,
            reservationId: true,
            amount: true,
          },
        },
        refunds: {
          where: { status: 'PROCESSED' },
          select: { amount: true, status: true },
        },
      },
    },
  });
  assert.equal(summaries.none.amountPaid, '0.00');
  assert.equal(summaries.none.outstanding, '20.00');
  assert.equal(summaries.none.paymentStatus, 'PENDING');
  assert.equal(summaries.full.amountPaid, '10.00');
  assert.equal(summaries.full.outstanding, '0.00');
  assert.equal(summaries.full.paymentStatus, 'PAID');
  assert.equal(summaries.partial.amountPaid, '15.00');
  assert.equal(summaries.partial.outstanding, '25.00');
  assert.equal(summaries.partial.paymentStatus, 'PARTIALLY_PAID');
  assert.equal(summaries['refund-a'].refunded, '4.01');
  assert.equal(summaries['refund-a'].amountPaid, '35.99');
  assert.equal(summaries['refund-a'].outstanding, '4.01');
  assert.equal(summaries['refund-a'].paymentStatus, 'PARTIALLY_REFUNDED');
  assert.equal(summaries['refund-b'].refunded, '6.00');
  assert.equal(summaries['refund-b'].amountPaid, '54.00');
  assert.equal(summaries['refund-b'].outstanding, '6.00');
  assert.equal(summaries['refund-b'].paymentStatus, 'PARTIALLY_REFUNDED');
});

test('empty completed-session pages do not open a transaction', async () => {
  const { service, calls } = createService([]);

  assert.deepEqual(await service.getSessionBalanceSummaries(actor, []), {});
  assert.deepEqual(calls, { transactions: 0, queries: 0 });
});

test('concurrent completed-session balance requests use one transaction and one payment query each', async () => {
  const sessions = Array.from({ length: 20 }, (_, index) => (
    session(`session-${index}`, '10.00')
  ));
  const { service, calls } = createService([]);

  const results = await Promise.all([
    service.getSessionBalanceSummaries(actor, sessions),
    service.getSessionBalanceSummaries(actor, sessions),
    service.getSessionBalanceSummaries(actor, sessions),
  ]);

  assert.equal(calls.transactions, 3);
  assert.equal(calls.queries, 3);
  assert.equal(Object.keys(results[0]).length, 20);
  assert.equal(results[0]['session-19'].outstanding, '10.00');
});
