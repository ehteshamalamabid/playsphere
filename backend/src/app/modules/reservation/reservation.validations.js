import { HttpError } from '../../utils/httpError.js';
import { validateContactNumber } from '../../lib/contactNumber.js';
import {
  rejectUnknownFields,
  requireObject,
  validateId,
  validateTimestamp,
} from '../../utils/requestValidation.js';

const reservationStatuses = ['CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'];
const minimumDurationMs = 30 * 60 * 1000;
const maximumDurationMs = 5 * 60 * 60 * 1000;

function validateInterval(startAtValue, endAtValue) {
  const startAt = validateTimestamp(startAtValue, 'startAt');
  const endAt = validateTimestamp(endAtValue, 'endAt');
  if (endAt.getTime() <= startAt.getTime()) {
    throw new HttpError(400, 'endAt must be later than startAt');
  }
  const durationMs = endAt.getTime() - startAt.getTime();
  if (durationMs < minimumDurationMs || durationMs > maximumDurationMs) {
    throw new HttpError(400, 'Reservation duration must be between 30 minutes and 5 hours');
  }
  if (startAt.getTime() <= Date.now()) {
    throw new HttpError(400, 'startAt must be in the future');
  }
  return { startAt, endAt };
}

function validateGuestName(value) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > 100) {
    throw new HttpError(400, 'guestName must be between 1 and 100 characters');
  }
  return value.trim();
}

function validateGuestContact(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > 100) {
    throw new HttpError(400, 'guestContact must be between 1 and 100 characters when provided');
  }
  return value.trim();
}

function normalizedGuestContact(contact) {
  return contact === undefined ? undefined : validateContactNumber(contact, 'guestContact');
}

export function validateGuestReservationCreate(body) {
  requireObject(body);
  rejectUnknownFields(body, [
    'stationId',
    'startAt',
    'endAt',
    'guestName',
    'guestContact',
  ]);
  if (body.guestName === undefined || body.guestContact === undefined) {
    throw new HttpError(400, 'Guest name and contact number are required');
  }
  const contact = validateGuestContact(body.guestContact);
  if (!contact || !/^\+?[\d\s()-]{7,24}$/.test(contact) ||
      contact.replace(/\D/g, '').length < 7 ||
      contact.replace(/\D/g, '').length > 15) {
    throw new HttpError(400, 'guestContact must be a valid phone number');
  }
  return {
    stationId: validateId(body.stationId, 'stationId'),
    ...validateInterval(body.startAt, body.endAt),
    guestName: validateGuestName(body.guestName),
    guestContact: contact,
    guestContactNormalized: normalizedGuestContact(contact),
  };
}

export function validateReservationCreate(body, role) {
  requireObject(body);
  const fields =
    role === 'CUSTOMER'
      ? ['stationId', 'startAt', 'endAt']
      : ['stationId', 'startAt', 'endAt', 'customerId', 'guestName', 'guestContact'];
  rejectUnknownFields(body, fields);

  const interval = validateInterval(body.startAt, body.endAt);
  const reservation = {
    stationId: validateId(body.stationId, 'stationId'),
    ...interval,
  };

  if (role === 'CUSTOMER') return reservation;

  const hasCustomerId = body.customerId !== undefined;
  const hasGuestDetails = body.guestName !== undefined || body.guestContact !== undefined;
  if (hasCustomerId === hasGuestDetails) {
    throw new HttpError(400, 'Provide either customerId or guestName, but not both');
  }

  if (hasCustomerId) {
    reservation.customerId = validateId(body.customerId, 'customerId');
    if (body.guestContact !== undefined) {
      throw new HttpError(400, 'guestContact is only allowed for a guest reservation');
    }
    return reservation;
  }

  reservation.guestName = validateGuestName(body.guestName);
  const guestContact = validateGuestContact(body.guestContact);
  if (guestContact !== undefined) {
    reservation.guestContact = guestContact;
    reservation.guestContactNormalized = normalizedGuestContact(guestContact);
  }
  return reservation;
}

export function validateReservationFilters(query) {
  const unknownField = Object.keys(query).find((field) => field !== 'status');
  if (unknownField) {
    throw new HttpError(400, `Unexpected query parameter: ${unknownField}`);
  }
  if (query.status === undefined) return {};
  if (!reservationStatuses.includes(query.status)) {
    throw new HttpError(400, `Status must be one of: ${reservationStatuses.join(', ')}`);
  }
  return { status: query.status };
}

export function validateAvailabilityQuery(query) {
  const allowedFields = ['stationId', 'startAt', 'endAt'];
  const unknownField = Object.keys(query).find((field) => !allowedFields.includes(field));
  if (unknownField) {
    throw new HttpError(400, `Unexpected query parameter: ${unknownField}`);
  }
  return {
    stationId: validateId(query.stationId, 'stationId'),
    ...validateInterval(query.startAt, query.endAt),
  };
}
