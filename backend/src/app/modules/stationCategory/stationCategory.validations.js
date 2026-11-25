import { HttpError } from '../../utils/httpError.js';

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

function validateName(value) {
  if (typeof value !== 'string' || value.trim().length < 1 || value.trim().length > 100) {
    throw new HttpError(400, 'Category name must be between 1 and 100 characters');
  }
  return value.trim();
}

function validateRate(value) {
  if (
    typeof value !== 'string' ||
    !/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(value) ||
    /^0(?:\.0{1,2})?$/.test(value)
  ) {
    throw new HttpError(
      400,
      'Base hourly rate must be a positive decimal string with at most 2 decimal places',
    );
  }
  return value;
}

export function validateCategoryCreate(body) {
  requireObject(body);
  rejectUnknownFields(body, ['name', 'baseHourlyRate']);
  return {
    name: validateName(body.name),
    baseHourlyRate: validateRate(body.baseHourlyRate),
  };
}

export function validateCategoryUpdate(body) {
  requireObject(body);
  rejectUnknownFields(body, ['name', 'baseHourlyRate']);
  const changes = {};
  if (Object.hasOwn(body, 'name')) changes.name = validateName(body.name);
  if (Object.hasOwn(body, 'baseHourlyRate')) {
    changes.baseHourlyRate = validateRate(body.baseHourlyRate);
  }
  if (Object.keys(changes).length === 0) {
    throw new HttpError(400, 'At least one category field must be provided');
  }
  return changes;
}

export function validateCategoryStatus(body) {
  requireObject(body);
  rejectUnknownFields(body, ['isActive']);
  if (typeof body.isActive !== 'boolean') {
    throw new HttpError(400, 'isActive must be a boolean');
  }
  return { isActive: body.isActive };
}

export function validateCategoryFilters(query) {
  const allowedFields = ['isActive'];
  const unknownField = Object.keys(query).find((field) => !allowedFields.includes(field));
  if (unknownField) {
    throw new HttpError(400, `Unexpected query parameter: ${unknownField}`);
  }
  if (query.isActive === undefined) return {};
  if (!['true', 'false'].includes(query.isActive)) {
    throw new HttpError(400, 'isActive must be true or false');
  }
  return { isActive: query.isActive === 'true' };
}
