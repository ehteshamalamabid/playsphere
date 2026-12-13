import { apiClient } from './apiClient.js';
import { readCollection, readData, readEntity } from './apiResponse.js';
import {
  cancelReservation,
  getCategories,
  getReservations,
  getStations,
} from './ownerManagementService.js';

function withParams(params) {
  return Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== ''),
  );
}

export {
  cancelReservation,
  getCategories,
  getReservations,
  getStations,
};

export async function checkReservationAvailability({ stationId, startAt, endAt }) {
  const response = await apiClient.get('/api/reservations/availability', {
    params: { stationId, startAt, endAt },
  });
  return readData(response, 'reservation availability');
}

export async function createReservation(details) {
  const response = await apiClient.post('/api/reservations', details);
  return readEntity(response, 'reservation', 'reservation');
}

export async function getReservation(reservationId) {
  const response = await apiClient.get(`/api/reservations/${reservationId}`);
  return readEntity(response, 'reservation', 'reservation');
}

export async function markReservationNoShow(reservationId) {
  const response = await apiClient.post(`/api/reservations/${reservationId}/no-show`);
  return readEntity(response, 'reservation', 'reservation');
}

export async function getActiveSessions(params = {}) {
  const response = await apiClient.get('/api/sessions/active', { params: withParams(params) });
  return readCollection(response, 'sessions', 'active session list');
}

export async function getSessionHistory(params = {}) {
  const response = await apiClient.get('/api/sessions/history', { params: withParams(params) });
  return readCollection(response, 'sessions', 'session history');
}

export async function getCompletedSessions(params = {}) {
  const response = await apiClient.get('/api/sessions/completed', { params: withParams(params) });
  const data = response?.data?.data;
  const sessions = readCollection(response, 'sessions', 'completed session list');
  if (!data?.pagination || !Number.isInteger(data.pagination.page)) {
    throw new Error('The API returned invalid completed-session pagination.');
  }
  return { sessions, pagination: data.pagination };
}

export async function getSession(sessionId) {
  const response = await apiClient.get(`/api/sessions/${sessionId}`);
  return readEntity(response, 'session', 'gaming session');
}

export async function startSession(details) {
  const response = await apiClient.post('/api/sessions', details);
  return readEntity(response, 'session', 'gaming session');
}

export async function updateSessionEstimate(sessionId, estimatedEndAt) {
  const response = await apiClient.patch(`/api/sessions/${sessionId}/estimated-end`, {
    estimatedEndAt,
  });
  return readEntity(response, 'session', 'gaming session');
}

export async function completeSession(sessionId) {
  const response = await apiClient.post(`/api/sessions/${sessionId}/complete`);
  return readEntity(response, 'session', 'gaming session');
}

export async function getPayments() {
  const response = await apiClient.get('/api/payments');
  return readCollection(response, 'payments', 'payment list');
}

export async function searchCustomers(query, type = 'all') {
  const response = await apiClient.get('/api/customers/search', {
    params: { q: query, type },
  });
  return readCollection(response, 'customers', 'customer search');
}

export async function lookupCustomerPayments(identity) {
  const response = await apiClient.post('/api/payments/customer-lookup', identity);
  return readCollection(response, 'records', 'customer payment lookup');
}

export async function getPayment(paymentId) {
  const response = await apiClient.get(`/api/payments/${paymentId}`);
  return readEntity(response, 'payment', 'payment details');
}

export async function getPendingPayments() {
  const response = await apiClient.get('/api/payments/pending-verifications');
  return readCollection(response, 'payments', 'pending payment list');
}

export async function getPendingPaymentCount() {
  const response = await apiClient.get('/api/payments/pending-verifications/count');
  const count = response?.data?.data?.count;
  if (response?.data?.status !== 'success' || !Number.isInteger(count) || count < 0) {
    throw new Error('The API returned an invalid pending-payment count.');
  }
  return count;
}

export async function getRefunds() {
  const response = await apiClient.get('/api/payments/refunds');
  return readCollection(response, 'refunds', 'refund list');
}

export async function recordManualPayment(details) {
  const response = await apiClient.post('/api/payments/manual', details);
  return readEntity(response, 'payment', 'payment');
}

export async function verifyPayment(paymentId, approved, note = '') {
  const response = await apiClient.post(`/api/payments/${paymentId}/verify`, {
    approved,
    ...(note.trim() ? { note: note.trim() } : {}),
  });
  return readEntity(response, 'payment', 'payment');
}

export async function verifyHoldPayment(holdId, paymentId, approved, note = '') {
  const response = await apiClient.post(
    `/api/payments/holds/${holdId}/payments/${paymentId}/verify`,
    { approved, ...(note.trim() ? { note: note.trim() } : {}) },
  );
  return readEntity(response, 'payment', 'payment');
}

export async function processRefund(paymentId, details) {
  const response = await apiClient.post(`/api/payments/${paymentId}/refund`, details);
  return readEntity(response, 'refund', 'refund');
}

export async function getPaymentOutstanding({ reservationId, sessionId }) {
  const response = await apiClient.get(
    reservationId
      ? `/api/payments/reservation/${reservationId}/outstanding`
      : `/api/payments/session/${sessionId}/outstanding`,
  );
  return readData(response, 'payment outstanding balance');
}

export async function getReservationPaymentHistory(reservationId) {
  const response = await apiClient.get(`/api/payments/reservation/${reservationId}`);
  return readData(response, 'reservation payment history');
}

export async function getSessionPaymentHistory(sessionId) {
  const response = await apiClient.get(`/api/payments/session/${sessionId}`);
  return readData(response, 'session payment history');
}

export async function createReservationHold(details, requestKey) {
  const response = await apiClient.post('/api/payments/holds', details, {
    headers: requestKey ? { 'Idempotency-Key': requestKey } : {},
  });
  return readEntity(response, 'hold', 'reservation hold');
}

export async function getReservationHold(holdId) {
  const response = await apiClient.get(`/api/payments/holds/${holdId}`);
  return readEntity(response, 'hold', 'reservation hold');
}

export async function submitHoldPayment(holdId, details) {
  const response = await apiClient.post(`/api/payments/hold/${holdId}/payment`, details);
  return readEntity(response, 'payment', 'advance payment');
}

export async function consentLatePayment(paymentId, reservationId) {
  const response = await apiClient.post(
    `/api/payments/${paymentId}/consent-late-application`,
    { reservationId },
  );
  return readEntity(response, 'consent', 'late payment consent');
}

export async function applyLatePayment(paymentId, reservationId) {
  const response = await apiClient.post(
    `/api/payments/${paymentId}/apply-late`,
    { reservationId },
  );
  return readEntity(response, 'payment', 'late payment application');
}

export async function expireReservationHolds() {
  const response = await apiClient.post('/api/payments/expire-holds');
  return readData(response, 'reservation hold expiration');
}
