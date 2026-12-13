import assert from 'node:assert/strict';
import test from 'node:test';
import { readCollection, readData, readEntity } from '../src/services/apiResponse.js';

test('API response readers reject null and missing response envelopes safely', () => {
  for (const response of [null, undefined, {}, { data: null }, { data: { status: 'success' } }]) {
    assert.throws(() => readCollection(response, 'payments', 'payment list'), /invalid payment list/);
    assert.throws(() => readData(response, 'payment data'), /invalid payment data/);
    assert.throws(() => readEntity(response, 'payment', 'payment'), /invalid payment/);
  }
});

test('API response readers distinguish empty collections and valid entities', () => {
  assert.deepEqual(readCollection({
    data: { status: 'success', data: { payments: [] } },
  }, 'payments', 'payment list'), []);
  assert.deepEqual(readEntity({
    data: { status: 'success', data: { payment: { id: 'payment-1' } } },
  }, 'payment', 'payment'), { id: 'payment-1' });
});
