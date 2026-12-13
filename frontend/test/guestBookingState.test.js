import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearPendingCustomerHoldRequest,
  clearPendingGuestBookingRequest,
  customerHoldStorageKey,
  getOrCreateCustomerHoldRequest,
  getOrCreateGuestBookingRequest,
  guestBookingsStorageKey,
  legacyGuestBookingStorageKey,
  loadSavedGuestBookings,
  pendingGuestBookingStorageKey,
  pendingCustomerHoldStorageKey,
  saveGuestBookings,
} from '../src/utils/guestBookingState.js';

function createStorage(values = {}) {
  const data = new Map(Object.entries(values));
  return {
    getItem(key) {
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}

test('guest booking references survive completed and expired bookings and retain multiple independent holds', () => {
  const storage = createStorage({
    [legacyGuestBookingStorageKey]: JSON.stringify({
      holdId: 'legacy-hold',
      accessToken: 'legacy-token',
    }),
  });
  const previous = loadSavedGuestBookings(storage);
  const saved = saveGuestBookings(storage, [
    ...previous,
    { holdId: 'completed-hold', accessToken: 'completed-token' },
    { holdId: 'expired-hold', accessToken: 'expired-token' },
  ]);

  assert.deepEqual(saved.map(({ holdId }) => holdId), [
    'legacy-hold',
    'completed-hold',
    'expired-hold',
  ]);
  assert.deepEqual(
    loadSavedGuestBookings(storage).map(({ holdId }) => holdId),
    ['legacy-hold', 'completed-hold', 'expired-hold'],
  );
  assert.equal(storage.getItem(legacyGuestBookingStorageKey), null);
});

test('guest hold retries are reusable without persisting guest name or contact details', async () => {
  const storage = createStorage();
  const request = {
    stationId: 'station-1',
    startAt: '2026-12-05T04:00:00.000Z',
    endAt: '2026-12-05T05:00:00.000Z',
    guestName: 'Guest',
    guestContact: '8801712345678',
  };
  let generated = 0;
  const createId = () => `secure-id-${++generated}`;
  const first = await getOrCreateGuestBookingRequest(request, null, storage, createId);
  const afterFailedRequest = await getOrCreateGuestBookingRequest(request, null, storage, createId);

  assert.deepEqual(afterFailedRequest, first);
  assert.equal(generated, 3);
  const pending = storage.getItem(pendingGuestBookingStorageKey);
  assert.equal(pending.includes(request.guestName), false);
  assert.equal(pending.includes(request.guestContact), false);
  assert.equal(JSON.parse(pending).length, 1);

  const nextBooking = await getOrCreateGuestBookingRequest(
    { ...request, startAt: '2026-12-05T06:00:00.000Z' },
    null,
    storage,
    createId,
  );
  assert.notEqual(nextBooking.requestKey, first.requestKey);
  assert.notEqual(nextBooking.accessToken, first.accessToken);
  assert.equal(JSON.parse(storage.getItem(pendingGuestBookingStorageKey)).length, 2);
  clearPendingGuestBookingRequest(storage, first.requestKey);
  assert.deepEqual(
    JSON.parse(storage.getItem(pendingGuestBookingStorageKey)).map(({ requestKey }) => requestKey),
    [nextBooking.requestKey],
  );
  assert.equal(storage.getItem(guestBookingsStorageKey), null);
});

test('guest booking history is bounded to the ten most recent references', () => {
  const storage = createStorage();
  const saved = saveGuestBookings(storage, Array.from({ length: 12 }, (_, index) => ({
    holdId: `hold-${index}`,
    accessToken: `token-${index}`,
  })));

  assert.equal(saved.length, 10);
  assert.equal(saved[0].holdId, 'hold-2');
  assert.equal(loadSavedGuestBookings(storage).length, 10);
});

test('registered hold retries reuse their idempotency key across reloads and customer identities', () => {
  const storage = createStorage();
  const details = {
    stationId: 'station-1',
    startAt: '2026-12-05T04:00:00.000Z',
    endAt: '2026-12-05T05:00:00.000Z',
  };
  let generated = 0;
  const createId = () => `customer-key-${++generated}`;
  const first = getOrCreateCustomerHoldRequest(details, 'customer-1', null, storage, createId);
  const afterReload = getOrCreateCustomerHoldRequest(details, 'customer-1', null, storage, createId);

  assert.deepEqual(afterReload, first);
  assert.equal(generated, 1);
  assert.deepEqual(JSON.parse(storage.getItem(pendingCustomerHoldStorageKey)), first);

  clearPendingCustomerHoldRequest(storage);
  const otherCustomer = getOrCreateCustomerHoldRequest(
    details,
    'customer-2',
    null,
    storage,
    createId,
  );
  assert.notEqual(otherCustomer.requestKey, first.requestKey);
  assert.equal(storage.getItem(customerHoldStorageKey), null);
});
