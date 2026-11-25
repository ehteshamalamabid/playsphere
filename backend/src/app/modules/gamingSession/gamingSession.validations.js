import { HttpError } from '../../utils/httpError.js';
import {
  rejectUnknownFields,
  requireObject,
  validateId,
  validateTimestamp,
} from '../../utils/requestValidation.js';

const guestNameMaxLength = 100;
const guestContactMaxLength = 100;

function validateGuestName(value) {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.trim().length > guestNameMaxLength
  ) {
    throw new HttpError(400, 'guestName must be between 1 and 100 characters');
  }
  return value.trim();
}

function validateGuestContact(value) {
  if (value === undefined || value === null) return undefined;
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.trim().length > guestContactMaxLength
  ) {
    throw new HttpError(
      400,
      'guestContact must be between 1 and 100 characters when provided',
    );
  }
  return value.trim();
}

function validateEstimate(value) {
  const estimatedEndAt = validateTimestamp(value, 'estimatedEndAt');
  if (estimatedEndAt.getTime() <= Date.now()) {
    throw new HttpError(400, 'estimatedEndAt must be in the future');
  }
  return estimatedEndAt;
}

export function validateSessionStart(body) {
  requireObject(body);
  const allowedFields = [
    'stationId',
    'customerId',
    'guestName',
    'guestContact',
    'reservationId',
    'estimatedEndAt',
  ];
  rejectUnknownFields(body, allowedFields);

  const hasReservation = body.reservationId !== undefined;
  const hasCustomer = body.customerId !== undefined;
  const hasGuest = body.guestName !== undefined || body.guestContact !== undefined;
  if (hasReservation === (hasCustomer || hasGuest)) {
    throw new HttpError(
      400,
      'Provide reservationId or exactly one of customerId or guestName',
    );
  }
  if (hasCustomer && hasGuest) {
    throw new HttpError(400, 'Provide either customerId or guestName, but not both');
  }
  if (hasGuest && body.guestName === undefined) {
    throw new HttpError(400, 'guestName is required for a guest session');
  }

  const session = {
    stationId: validateId(body.stationId, 'stationId'),
    estimatedEndAt: validateEstimate(body.estimatedEndAt),
  };

  if (hasReservation) {
    session.reservationId = validateId(body.reservationId, 'reservationId');
    return session;
  }
  if (hasCustomer) {
    session.customerId = validateId(body.customerId, 'customerId');
    if (body.guestContact !== undefined) {
      throw new HttpError(400, 'guestContact is only allowed for a guest session');
    }
    return session;
  }

  session.guestName = validateGuestName(body.guestName);
  const guestContact = validateGuestContact(body.guestContact);
  if (guestContact !== undefined) session.guestContact = guestContact;
  return session;
}

export function validateEstimateUpdate(body) {
  requireObject(body);
  rejectUnknownFields(body, ['estimatedEndAt']);
  return { estimatedEndAt: validateEstimate(body.estimatedEndAt) };
}

function validateOptionalFilterId(query, fieldName) {
  return query[fieldName] === undefined
    ? undefined
    : validateId(query[fieldName], fieldName);
}

export function validateActiveSessionFilters(query) {
  rejectUnknownFields(query, ['stationId']);
  const stationId = validateOptionalFilterId(query, 'stationId');
  return stationId ? { stationId } : {};
}

export function validateSessionHistoryFilters(query) {
  rejectUnknownFields(query, ['stationId', 'customerId', 'from', 'to']);
  const filters = {};
  const stationId = validateOptionalFilterId(query, 'stationId');
  const customerId = validateOptionalFilterId(query, 'customerId');
  if (stationId) filters.stationId = stationId;
  if (customerId) filters.customerId = customerId;

  const from = query.from === undefined ? undefined : validateTimestamp(query.from, 'from');
  const to = query.to === undefined ? undefined : validateTimestamp(query.to, 'to');
  if (from && to && from.getTime() > to.getTime()) {
    throw new HttpError(400, 'from must be earlier than or equal to to');
  }
  if (from || to) {
    filters.endAt = {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {}),
    };
  }
  return filters;
}
