import assert from 'node:assert/strict';
import test from 'node:test';
import {
  filterCustomerPayments,
  getCustomerPaymentsState,
  isValidCustomerReservationList,
} from '../src/utils/customerPayments.js';

test('customer payment rendering handles the initial loading value and empty history', () => {
  assert.deepEqual(filterCustomerPayments(null), []);
  assert.deepEqual(filterCustomerPayments([]), []);
  assert.equal(getCustomerPaymentsState(null), 'loading');
  assert.equal(getCustomerPaymentsState([]), 'empty');
  assert.equal(getCustomerPaymentsState([{ id: 'payment-1' }]), 'populated');
  assert.equal(getCustomerPaymentsState(null, 'API unavailable'), 'error');
});

test('customer reservation responses reject missing and malformed rows without throwing', () => {
  assert.equal(isValidCustomerReservationList([]), true);
  assert.equal(isValidCustomerReservationList([{ id: 'reservation-1' }]), true);
  assert.equal(isValidCustomerReservationList(null), false);
  assert.equal(isValidCustomerReservationList([{ id: 'reservation-1' }, null]), false);
  assert.equal(isValidCustomerReservationList([{ status: 'CONFIRMED' }]), false);
});

test('customer payment filters include payment and verification statuses', () => {
  const payments = [
    { id: 'pending', status: 'PENDING', verificationStatus: 'PENDING' },
    { id: 'partial', status: 'PARTIALLY_PAID', verificationStatus: 'VERIFIED' },
    { id: 'refunded', status: 'REFUNDED', verificationStatus: 'VERIFIED' },
  ];
  assert.deepEqual(filterCustomerPayments(payments).map(({ id }) => id), [
    'pending',
    'partial',
    'refunded',
  ]);
  assert.deepEqual(filterCustomerPayments(payments, 'PENDING').map(({ id }) => id), ['pending']);
  assert.deepEqual(
    filterCustomerPayments(payments, 'PARTIALLY_PAID').map(({ id }) => id),
    ['partial'],
  );
  assert.deepEqual(filterCustomerPayments(payments, 'REFUNDED').map(({ id }) => id), ['refunded']);
});
