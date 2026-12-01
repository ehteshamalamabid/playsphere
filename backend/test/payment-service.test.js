import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPaymentService } from '../src/app/modules/payment/payment.services.js';
import {
  validateLatePaymentApplication,
  validateLatePaymentConsent,
  validateManualPayment,
  validateOnlineReference,
  validateRefund,
} from '../src/app/modules/payment/payment.validations.js';

test('customers cannot record, verify, transfer, or refund payments', async () => {
  const service = createPaymentService({});
  const customer = { id: 'customer-1', role: 'CUSTOMER' };
  await assert.rejects(service.recordManualPayment(customer, {}), { statusCode: 403 });
  await assert.rejects(service.verifyPayment(customer, 'payment-1', {}), { statusCode: 403 });
  await assert.rejects(service.verifyHoldPayment(customer, 'hold-1', 'payment-1', {}), { statusCode: 403 });
  await assert.rejects(service.applyLatePayment(customer, 'payment-1', {}), { statusCode: 403 });
  await assert.rejects(service.processRefund(customer, 'payment-1', {}), { statusCode: 403 });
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
