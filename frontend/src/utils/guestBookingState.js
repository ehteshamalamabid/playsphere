export const guestBookingsStorageKey = 'PlaySphere-guest-bookings';
export const legacyGuestBookingStorageKey = 'PlaySphere-guest-booking';
export const pendingGuestBookingStorageKey = 'PlaySphere-pending-guest-booking';
export const customerHoldStorageKey = 'PlaySphere-customer-booking-hold';
export const pendingCustomerHoldStorageKey = 'PlaySphere-pending-customer-hold';

function isGuestBooking(value) {
  return typeof value?.holdId === 'string' && typeof value?.accessToken === 'string';
}

export function loadSavedGuestBookings(storage) {
  try {
    const saved = JSON.parse(
      storage.getItem(guestBookingsStorageKey) ||
      storage.getItem(legacyGuestBookingStorageKey) ||
      '[]',
    );
    const entries = Array.isArray(saved) ? saved : [saved];
    return entries.filter(isGuestBooking).slice(-10);
  } catch {
    return [];
  }
}

export function saveGuestBookings(storage, bookings) {
  const saved = bookings.filter(isGuestBooking).slice(-10);
  storage.setItem(guestBookingsStorageKey, JSON.stringify(saved));
  storage.removeItem(legacyGuestBookingStorageKey);
  return saved;
}

export async function getOrCreateGuestBookingRequest(request, current, storage, createId) {
  const requestSignature = JSON.stringify(request);
  if (current?.requestSignature === requestSignature) return current;

  let savedRequests = [];
  try {
    const saved = JSON.parse(storage.getItem(pendingGuestBookingStorageKey) || '[]');
    savedRequests = Array.isArray(saved) ? saved : [];
  } catch {
    storage.removeItem(pendingGuestBookingStorageKey);
  }

  for (const saved of savedRequests) {
    if (
      typeof saved?.signature === 'string' &&
      typeof saved.requestKey === 'string' &&
      typeof saved.accessToken === 'string' &&
      await fingerprintGuestRequest(request, saved.accessToken) === saved.signature
    ) {
      return { ...saved, requestSignature };
    }
  }

  const accessToken = `${createId()}${createId()}`;
  const created = {
    signature: await fingerprintGuestRequest(request, accessToken),
    requestKey: createId(),
    accessToken,
  };
  storage.setItem(
    pendingGuestBookingStorageKey,
    JSON.stringify([...savedRequests, created].slice(-10)),
  );
  return { ...created, requestSignature };
}

async function fingerprintGuestRequest(request, accessToken) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('This browser cannot securely protect pending guest booking details.');
  }
  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(accessToken),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(JSON.stringify(request)),
  );
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function clearPendingGuestBookingRequest(storage, requestKey) {
  try {
    const saved = JSON.parse(storage.getItem(pendingGuestBookingStorageKey) || '[]');
    if (!Array.isArray(saved)) {
      storage.removeItem(pendingGuestBookingStorageKey);
      return;
    }
    const remaining = saved.filter((entry) => entry?.requestKey !== requestKey);
    if (remaining.length === 0) storage.removeItem(pendingGuestBookingStorageKey);
    else storage.setItem(pendingGuestBookingStorageKey, JSON.stringify(remaining));
  } catch {
    storage.removeItem(pendingGuestBookingStorageKey);
  }
}

export function getOrCreateCustomerHoldRequest(details, customerId, current, storage, createId) {
  const signature = JSON.stringify({ customerId, ...details });
  if (current?.signature === signature) return current;

  try {
    const saved = JSON.parse(storage.getItem(pendingCustomerHoldStorageKey) || 'null');
    if (saved?.signature === signature && typeof saved.requestKey === 'string') {
      return saved;
    }
  } catch {
    storage.removeItem(pendingCustomerHoldStorageKey);
  }

  const created = { signature, requestKey: createId() };
  storage.setItem(pendingCustomerHoldStorageKey, JSON.stringify(created));
  return created;
}

export function clearPendingCustomerHoldRequest(storage) {
  storage.removeItem(pendingCustomerHoldStorageKey);
}

export function loadSavedCustomerHold(storage) {
  try {
    const saved = JSON.parse(storage.getItem(customerHoldStorageKey) || 'null');
    return typeof saved?.customerId === 'string' && typeof saved?.holdId === 'string'
      ? saved
      : null;
  } catch {
    return null;
  }
}

export function saveCustomerHold(storage, customerId, holdId) {
  const saved = { customerId, holdId };
  storage.setItem(customerHoldStorageKey, JSON.stringify(saved));
  return saved;
}
