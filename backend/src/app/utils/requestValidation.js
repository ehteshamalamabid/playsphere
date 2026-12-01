import { HttpError } from './httpError.js';

const timestampPattern =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(?:Z|([+-])(\d{2}):(\d{2}))$/;

export function requireObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object');
  }
}

export function rejectUnknownFields(body, allowedFields) {
  const unknownField = Object.keys(body).find((field) => !allowedFields.includes(field));
  if (unknownField) {
    throw new HttpError(400, `Unexpected field: ${unknownField}`);
  }
}

export function validateId(value, fieldName) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 100) {
    throw new HttpError(400, `${fieldName} is required`);
  }
  return value.trim();
}

export function validatePositiveDecimal(value, fieldName) {
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new HttpError(400, `${fieldName} must be a positive decimal`);
  }
  const decimalPattern = /^\d+(?:\.\d{1,2})?$/;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) {
      throw new HttpError(400, `${fieldName} must be a positive decimal`);
    }
  } else if (!decimalPattern.test(value.trim())) {
    throw new HttpError(400, `${fieldName} must be a positive decimal`);
  }
  const amount = value.toString();
  const [whole, fraction = ''] = amount.split('.');
  if (Number(whole) <= 0 && Number(fraction) <= 0) {
    throw new HttpError(400, `${fieldName} must be greater than zero`);
  }
  return amount;
}

export function validateTimestamp(value, fieldName) {
  const parts = typeof value === 'string' ? value.match(timestampPattern) : null;
  if (!parts) {
    throw new HttpError(
      400,
      `${fieldName} must be an ISO-8601 timestamp with an explicit timezone`,
    );
  }
  const [
    ,
    yearValue,
    monthValue,
    dayValue,
    hourValue,
    minuteValue,
    secondValue,
    fraction,
    ,
    offsetHourValue,
    offsetMinuteValue,
  ] = parts;
  const year = Number(yearValue);
  const month = Number(monthValue);
  const day = Number(dayValue);
  const hour = Number(hourValue);
  const minute = Number(minuteValue);
  const second = Number(secondValue);
  const offsetHour = Number(offsetHourValue || 0);
  const offsetMinute = Number(offsetMinuteValue || 0);
  const milliseconds = Number((fraction || '').padEnd(3, '0'));
  const calendar = new Date(0);
  calendar.setUTCHours(hour, minute, second, milliseconds);
  calendar.setUTCFullYear(year, month - 1, day);
  if (
    calendar.getUTCFullYear() !== year ||
    calendar.getUTCMonth() !== month - 1 ||
    calendar.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    offsetHour > 23 ||
    offsetMinute > 59
  ) {
    throw new HttpError(400, `${fieldName} must be a valid timestamp`);
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new HttpError(400, `${fieldName} must be a valid timestamp`);
  }
  return date;
}
