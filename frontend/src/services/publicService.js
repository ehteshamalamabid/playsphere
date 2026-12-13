import { apiClient } from './apiClient.js';
import { readCollection, readData, readEntity } from './apiResponse.js';

export async function getPublicCategories() {
  const response = await apiClient.get('/api/public/categories');
  return readCollection(response, 'categories', 'public category list');
}

export async function getPublicStations(categoryId) {
  const response = await apiClient.get(
    `/api/public/categories/${encodeURIComponent(categoryId)}/stations`,
  );
  return readCollection(response, 'stations', 'public station list');
}

export async function getPublicBusinessHours() {
  const response = await apiClient.get('/api/public/business-hours');
  return readData(response, 'public business hours').businessHours ?? null;
}

export async function checkPublicAvailability({ stationId, startAt, endAt }) {
  const response = await apiClient.get('/api/public/availability', {
    params: { stationId, startAt, endAt },
  });
  return readData(response, 'public availability');
}

export async function createGuestHold(details, requestKey, accessToken) {
  const response = await apiClient.post('/api/public/holds', details, {
    headers: {
      'Idempotency-Key': requestKey,
      'X-Booking-Access-Token': accessToken,
    },
  });
  return readEntity(response, 'hold', 'guest reservation hold');
}

export async function getGuestHold(holdId, accessToken) {
  const response = await apiClient.get(`/api/public/holds/${encodeURIComponent(holdId)}`, {
    headers: { 'X-Booking-Access-Token': accessToken },
  });
  return readEntity(response, 'hold', 'guest reservation hold');
}

export async function submitGuestHoldPayment(holdId, details, accessToken) {
  const response = await apiClient.post(
    `/api/public/holds/${encodeURIComponent(holdId)}/payment`,
    details,
    { headers: { 'X-Booking-Access-Token': accessToken } },
  );
  return readEntity(response, 'payment', 'guest advance payment');
}
