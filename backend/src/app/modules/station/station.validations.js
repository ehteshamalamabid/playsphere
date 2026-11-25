import { HttpError } from '../../utils/httpError.js';

const stationStatuses = ['AVAILABLE', 'IN_USE', 'MAINTENANCE', 'INACTIVE'];

function requireObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object');
  }
}

function rejectUnknownFields(body, allowedFields) {
  const unknownField = Object.keys(body).find((field) => !allowedFields.includes(field));
  if (unknownField) {
    throw new HttpError(400, `Unexpected field: ${unknownField}`);
  }
}

function validateStationNumber(value) {
  if (typeof value !== 'string' || value.trim().length < 1 || value.trim().length > 50) {
    throw new HttpError(400, 'Station number must be between 1 and 50 characters');
  }
  return value.trim();
}

function validateCategoryId(value) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new HttpError(400, 'A station category ID is required');
  }
  return value.trim();
}

function validateRate(value) {
  if (value === null) return null;
  if (
    typeof value !== 'string' ||
    !/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(value) ||
    /^0(?:\.0{1,2})?$/.test(value)
  ) {
    throw new HttpError(
      400,
      'Hourly rate override must be a positive decimal string with at most 2 decimal places, or null',
    );
  }
  return value;
}

export function validateStationCreate(body) {
  requireObject(body);
  rejectUnknownFields(body, ['stationNumber', 'categoryId', 'hourlyRateOverride']);
  const station = {
    stationNumber: validateStationNumber(body.stationNumber),
    categoryId: validateCategoryId(body.categoryId),
  };
  if (Object.hasOwn(body, 'hourlyRateOverride')) {
    station.hourlyRateOverride = validateRate(body.hourlyRateOverride);
  }
  return station;
}

export function validateStationUpdate(body) {
  requireObject(body);
  rejectUnknownFields(body, ['stationNumber', 'categoryId', 'hourlyRateOverride']);
  const changes = {};
  if (Object.hasOwn(body, 'stationNumber')) {
    changes.stationNumber = validateStationNumber(body.stationNumber);
  }
  if (Object.hasOwn(body, 'categoryId')) {
    changes.categoryId = validateCategoryId(body.categoryId);
  }
  if (Object.hasOwn(body, 'hourlyRateOverride')) {
    changes.hourlyRateOverride = validateRate(body.hourlyRateOverride);
  }
  if (Object.keys(changes).length === 0) {
    throw new HttpError(400, 'At least one station field must be provided');
  }
  return changes;
}

export function validateStationStatus(body) {
  requireObject(body);
  rejectUnknownFields(body, ['status']);
  if (!stationStatuses.includes(body.status)) {
    throw new HttpError(400, `Status must be one of: ${stationStatuses.join(', ')}`);
  }
  return { status: body.status };
}

export function validateStationFilters(query) {
  const allowedFields = ['categoryId', 'status'];
  const unknownField = Object.keys(query).find((field) => !allowedFields.includes(field));
  if (unknownField) {
    throw new HttpError(400, `Unexpected query parameter: ${unknownField}`);
  }
  const filters = {};
  if (query.categoryId !== undefined) {
    filters.categoryId = validateCategoryId(query.categoryId);
  }
  if (query.status !== undefined) {
    if (!stationStatuses.includes(query.status)) {
      throw new HttpError(400, `Status must be one of: ${stationStatuses.join(', ')}`);
    }
    filters.status = query.status;
  }
  return filters;
}
