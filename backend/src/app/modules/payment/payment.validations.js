import { HttpError } from '../../utils/httpError.js';
import {
  rejectUnknownFields,
  requireObject,
  validateId,
  validatePositiveDecimal,
} from '../../utils/requestValidation.js';

const methods = ['CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK_TRANSFER'];

function validateMethod(value) {
  if (!methods.includes(value)) {
    throw new HttpError(400, `method must be one of: ${methods.join(', ')}`);
  }
  return value;
}

export function validateManualPayment(body) {
  requireObject(body);
  rejectUnknownFields(body, ['amount', 'method', 'reference', 'reservationId', 'sessionId']);
  if ((body.reservationId !== undefined) === (body.sessionId !== undefined)) {
    throw new HttpError(400, 'Provide exactly one of reservationId or sessionId');
  }
  return {
    amount: validatePositiveDecimal(body.amount, 'amount'),
    method: validateMethod(body.method),
    reference: body.reference === undefined ? undefined : validateReference(body.reference),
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
