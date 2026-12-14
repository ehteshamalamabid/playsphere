import { HttpError } from '../../utils/httpError.js';
import {
  rejectUnknownFields,
  requireObject,
  validateId,
  validatePositiveDecimal,
} from '../../utils/requestValidation.js';
import { validateContactNumber } from '../../lib/contactNumber.js';

const methods = ['CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK_TRANSFER'];

export function validatePaymentListFilters(query) {
  rejectUnknownFields(query, ['limit']);
  if (query.limit === undefined) return {};
  if (typeof query.limit !== 'string' || !/^\d+$/.test(query.limit)) {
    throw new HttpError(400, 'limit must be a positive integer');
  }
  const limit = Number(query.limit);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
    throw new HttpError(400, 'limit must be between 1 and 50');
  }
  return { limit };
}

function validateMethod(value) {
  if (!methods.includes(value)) {
    throw new HttpError(400, `method must be one of: ${methods.join(', ')}`);
  }
  return value;
}

export function validateManualPayment(body) {
  requireObject(body);
  rejectUnknownFields(body, ['amount', 'method', 'reference', 'reservationId', 'sessionId', 'requestKey']);
  if ((body.reservationId !== undefined) === (body.sessionId !== undefined)) {
    throw new HttpError(400, 'Provide exactly one of reservationId or sessionId');
  }
  return {
    amount: validatePositiveDecimal(body.amount, 'amount'),
    method: validateMethod(body.method),
    reference: body.reference === undefined ? undefined : validateReference(body.reference),
    requestKey: body.requestKey === undefined ? undefined : validateRequestKey(body.requestKey),
    reservationId: body.reservationId === undefined ? undefined : validateId(body.reservationId, 'reservationId'),
    sessionId: body.sessionId === undefined ? undefined : validateId(body.sessionId, 'sessionId'),
  };
}

export function validateReference(value) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > 160) {
    throw new HttpError(400, 'reference must be between 1 and 160 characters');
  }
  return value.trim();
}

export function validateOnlineReference(body) {
  requireObject(body);
  rejectUnknownFields(body, ['reference', 'method']);
  const method = validateMethod(body.method);
  if (method === 'CASH') {
    throw new HttpError(400, 'CASH payments must be recorded manually by staff');
  }
  return {
    reference: validateReference(body.reference),
    method,
  };
}

export function validateVerifyPayment(body) {
  requireObject(body);
  rejectUnknownFields(body, ['approved', 'note']);
  if (typeof body.approved !== 'boolean') {
    throw new HttpError(400, 'approved must be a boolean');
  }
  if (body.note !== undefined && (typeof body.note !== 'string' || body.note.trim().length > 500)) {
    throw new HttpError(400, 'note must be at most 500 characters');
  }
  return { approved: body.approved, note: body.note?.trim() };
}

export function validateRefund(body) {
  requireObject(body);
  rejectUnknownFields(body, ['amount', 'method', 'reference', 'reason', 'requestKey']);
  if (typeof body.reason !== 'string' || body.reason.trim().length === 0 || body.reason.trim().length > 500) {
    throw new HttpError(400, 'reason must be between 1 and 500 characters');
  }
  return {
    amount: validatePositiveDecimal(body.amount, 'amount'),
    method: validateMethod(body.method),
    reference: body.reference === undefined ? undefined : validateReference(body.reference),
    reason: body.reason.trim(),
    requestKey: validateRequestKey(body.requestKey),
  };
}

function validateRequestKey(value) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > 100) {
    throw new HttpError(400, 'requestKey must be between 1 and 100 characters');
  }
  return value.trim();
}

export function validateLatePaymentApplication(body) {
  requireObject(body);
  rejectUnknownFields(body, ['reservationId']);
  return {
    reservationId: validateId(body.reservationId, 'reservationId'),
  };
}

export function validateLatePaymentConsent(body) {
  requireObject(body);
  rejectUnknownFields(body, ['reservationId']);
  return { reservationId: validateId(body.reservationId, 'reservationId') };
}

export function validateCustomerPaymentLookup(body) {
  requireObject(body);
  rejectUnknownFields(body, [
    'type',
    'customerId',
    'guestName',
    'guestContact',
    'reservationIds',
    'holdIds',
    'sessionIds',
  ]);
  if (body.type === 'registered') {
    if (body.guestName !== undefined || body.guestContact !== undefined) {
      throw new HttpError(400, 'Registered customer lookup cannot include guest details');
    }
    return { type: 'registered', customerId: validateId(body.customerId, 'customerId') };
  }
  if (body.type !== 'guest') {
    throw new HttpError(400, 'type must be registered or guest');
  }
  if (typeof body.guestName !== 'string' ||
      body.guestName.trim().length === 0 ||
      body.guestName.trim().length > 100) {
    throw new HttpError(400, 'guestName must be between 1 and 100 characters');
  }
  const recordIds = {};
  for (const [field, output] of [
    ['reservationIds', 'reservationIds'],
    ['holdIds', 'holdIds'],
    ['sessionIds', 'sessionIds'],
  ]) {
    if (body[field] === undefined) {
      recordIds[output] = [];
      continue;
    }
    if (!Array.isArray(body[field]) || body[field].length > 50) {
      throw new HttpError(400, `${field} must be an array of at most 50 IDs`);
    }
    recordIds[output] = [...new Set(body[field].map((id) => validateId(id, field)))];
  }
  if (!Object.values(recordIds).some((ids) => ids.length > 0)) {
    throw new HttpError(400, 'Guest lookup requires at least one matched booking or session');
  }
  return {
    type: 'guest',
    guestName: body.guestName.trim(),
    guestContactNormalized: body.guestContact === undefined
      ? undefined
      : validateContactNumber(body.guestContact, 'guestContact'),
    ...recordIds,
  };
}
