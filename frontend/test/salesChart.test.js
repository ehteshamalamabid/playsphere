import assert from 'node:assert/strict';
import test from 'node:test';
import { hasSalesActivity } from '../src/utils/salesChart.js';
import { formatMoney } from '../src/utils/dashboardFormatters.js';

test('sales chart treats no activity as empty but still includes refund-only periods', () => {
  assert.equal(hasSalesActivity({ buckets: [{ gross: '0.00', refunds: '0.00' }] }), false);
  assert.equal(hasSalesActivity({ buckets: [{ gross: '0.00', refunds: '8.50' }] }), true);
  assert.equal(hasSalesActivity(null), false);
});

test('BDT currency formatting uses the taka symbol', () => {
  assert.match(formatMoney('1234.50'), /৳/);
});
