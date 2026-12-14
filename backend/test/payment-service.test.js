import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPaymentService } from '../src/app/modules/payment/payment.services.js';
import {
  validateLatePaymentApplication,
  validateLatePaymentConsent,
  validateManualPayment,
  validateOnlineReference,
  validatePaymentListFilters,
  validateRefund,
} from '../src/app/modules/payment/payment.validations.js';

test('payment list limits are optional, positive, and capped', () => {
  assert.deepEqual(validatePaymentListFilters({}), {});
  assert.deepEqual(validatePaymentListFilters({ limit: '5' }), { limit: 5 });
  assert.throws(() => validatePaymentListFilters({ limit: '0' }), { statusCode: 400 });
  assert.throws(() => validatePaymentListFilters({ limit: '51' }), { statusCode: 400 });
  assert.throws(() => validatePaymentListFilters({ limit: '5.5' }), { statusCode: 400 });
});

test('customers cannot record, verify, transfer, or refund payments', async () => {
  const service = createPaymentService({});
  const customer = { id: 'customer-1', role: 'CUSTOMER' };
  await assert.rejects(service.recordManualPayment(customer, {}), { statusCode: 403 });
  await assert.rejects(service.verifyPayment(customer, 'payment-1', {}), { statusCode: 403 });
  await assert.rejects(service.verifyHoldPayment(customer, 'hold-1', 'payment-1', {}), { statusCode: 403 });
  await assert.rejects(service.applyLatePayment(customer, 'payment-1', {}), { statusCode: 403 });
  await assert.rejects(service.processRefund(customer, 'payment-1', {}), { statusCode: 403 });
});

test('pending-verification count includes submitted proofs but excludes fully refunded late proofs', async () => {
  let actualWhere;
  const service = createPaymentService({
    payment: {
      async count({ where }) {
        actualWhere = where;
        return 2;
      },
    },
  });
  assert.equal(await service.pendingVerificationCount({ id: 'employee-1', role: 'EMPLOYEE' }), 2);
  assert.deepEqual(actualWhere, {
    OR: [
      { verificationStatus: 'PENDING' },
      {
        verificationStatus: 'LATE_MANUAL_HANDLING',
        status: { not: 'REFUNDED' },
      },
    ],
  });
  await assert.rejects(
    service.pendingVerificationCount({ id: 'customer-1', role: 'CUSTOMER' }),
    { statusCode: 403 },
  );
});

test('refund requests require a positive amount, supported method, reason, and idempotency key', () => {
  const refund = validateRefund({
    amount: '12.50',
    method: 'BKASH',
    reason: 'Duplicate payment',
    requestKey: 'refund-request-1',
  });
  assert.equal(refund.amount, '12.50');
  assert.equal(refund.requestKey, 'refund-request-1');
  assert.throws(() => validateRefund({
    amount: '12.50',
    method: 'BKASH',
    reason: 'Duplicate payment',
  }), { statusCode: 400 });
});

test('late payment application is bound to an explicit reservation and consent is a separate customer action', () => {
  assert.deepEqual(
    validateLatePaymentApplication({ reservationId: 'reservation-1' }),
    { reservationId: 'reservation-1' },
  );
  assert.deepEqual(
    validateLatePaymentConsent({ reservationId: 'reservation-1' }),
    { reservationId: 'reservation-1' },
  );
  assert.throws(
    () => validateLatePaymentApplication({ reservationId: 'reservation-1', customerConsent: true }),
    { statusCode: 400 },
  );
});

test('customer payment lookup is scoped to the owning reservation, session, or hold', async () => {
  let actualWhere;
  const service = createPaymentService({
    payment: {
      findFirst: async ({ where }) => {
        actualWhere = where;
        return null;
      },
    },
  });
  await assert.rejects(
    service.getPayment({ id: 'customer-1', role: 'CUSTOMER' }, 'payment-1'),
    { statusCode: 404 },
  );
  assert.deepEqual(actualWhere, {
    id: 'payment-1',
    OR: [
      { reservation: { customerId: 'customer-1' } },
      { session: { customerId: 'customer-1' } },
      { hold: { customerId: 'customer-1' } },
    ],
  });
});

test('customer payment history list is scoped to the owning reservation, session, or hold', async () => {
  let actualWhere;
  const service = createPaymentService({
    payment: {
      async findMany({ where }) {
        actualWhere = where;
        return [];
      },
    },
  });
  assert.deepEqual(
    await service.listPayments({ id: 'customer-2', role: 'CUSTOMER' }),
    [],
  );
  assert.deepEqual(actualWhere, {
    OR: [
      { reservation: { customerId: 'customer-2' } },
      { session: { customerId: 'customer-2' } },
      { hold: { customerId: 'customer-2' } },
    ],
  });
});

test('dashboard payment limit reduces rows without changing payment-list ordering', async () => {
  let findQuery;
  const service = createPaymentService({
    payment: {
      async findMany(query) {
        findQuery = query;
        return [];
      },
    },
  });

  await service.listPayments({ id: 'employee-1', role: 'EMPLOYEE' }, { limit: 5 });
  assert.equal(findQuery.take, 5);
  assert.deepEqual(findQuery.orderBy, { createdAt: 'desc' });
});

test('customer cannot request an outstanding balance for another customer reservation', async () => {
  let actualWhere;
  const service = createPaymentService({
    reservation: {
      async findFirst({ where }) {
        actualWhere = where;
        return null;
      },
    },
  });
  await assert.rejects(
    service.outstanding(
      { id: 'customer-2', role: 'CUSTOMER' },
      { reservationId: 'private-reservation' },
    ),
    { statusCode: 404 },
  );
  assert.deepEqual(actualWhere, {
    id: 'private-reservation',
    customerId: 'customer-2',
  });
});

test('cash cannot be submitted as online proof but remains valid for staff-recorded payments', async () => {
  assert.throws(
    () => validateOnlineReference({ method: 'CASH', reference: 'cash-receipt-1' }),
    { statusCode: 400 },
  );
  assert.equal(
    validateManualPayment({ amount: '5.00', method: 'CASH', sessionId: 'session-1' }).method,
    'CASH',
  );

  const service = createPaymentService({});
  await assert.rejects(
    service.submitHoldPayment(
      { id: 'customer-1', role: 'CUSTOMER' },
      'hold-1',
      { method: 'CASH', reference: 'cash-receipt-1' },
    ),
    { statusCode: 400 },
  );
});
