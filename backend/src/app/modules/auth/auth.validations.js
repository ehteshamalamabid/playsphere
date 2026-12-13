import { HttpError } from '../../utils/httpError.js';
import { validateContactNumber } from '../../lib/contactNumber.js';

function requireObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object');
  }
}

function rejectUnknownFields(body, allowedFields) {
  const unknownFields = Object.keys(body).filter((field) => !allowedFields.includes(field));
  if (unknownFields.includes('role')) {
    throw new HttpError(400, 'Public registration cannot assign a user role');
  }
  if (unknownFields.length > 0) {
    throw new HttpError(400, `Unexpected field: ${unknownFields[0]}`);
  }
}

function validateName(value) {
  if (typeof value !== 'string' || value.trim().length < 1 || value.trim().length > 100) {
    throw new HttpError(400, 'Name must be between 1 and 100 characters');
  }
  return value.trim();
}

function validateEmail(value) {
  if (
    typeof value !== 'string' ||
    value.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  ) {
    throw new HttpError(400, 'A valid email address is required');
  }
  return value.trim().toLowerCase();
}

function validatePassword(value) {
  if (
    typeof value !== 'string' ||
    value.length < 8 ||
    Buffer.byteLength(value, 'utf8') > 72
  ) {
    throw new HttpError(400, 'Password must be at least 8 characters and no more than 72 bytes');
  }
  return value;
}

function validateCredentials(body, fields) {
  requireObject(body);
  rejectUnknownFields(body, fields);
  return {
    email: validateEmail(body.email),
    password: validatePassword(body.password),
  };
}

export function validateRegistration(body) {
  requireObject(body);
  rejectUnknownFields(body, ['name', 'email', 'password', 'contactNumber']);
  return {
    name: validateName(body.name),
    email: validateEmail(body.email),
    password: validatePassword(body.password),
    ...(body.contactNumber === undefined
      ? {}
      : { contactNumber: validateContactNumber(body.contactNumber) }),
  };
}

export function validateLogin(body) {
  return validateCredentials(body, ['email', 'password']);
}

export function validateEmployeeCreation(body) {
  return validateRegistration(body);
}

export function validateAccountUpdate(body, { requireCurrentPassword = false } = {}) {
  requireObject(body);
  const allowedFields = ['name', 'email', 'password', 'contactNumber'];
  if (requireCurrentPassword) {
    allowedFields.push('currentPassword');
  }
  rejectUnknownFields(body, allowedFields);

  const update = {};
  if (Object.hasOwn(body, 'name')) update.name = validateName(body.name);
  if (Object.hasOwn(body, 'email')) update.email = validateEmail(body.email);
  if (Object.hasOwn(body, 'contactNumber')) {
    update.contactNumber = validateContactNumber(body.contactNumber);
  }
  if (Object.hasOwn(body, 'password')) update.password = validatePassword(body.password);
  if (Object.hasOwn(body, 'currentPassword')) {
    update.currentPassword = validatePassword(body.currentPassword);
  }

  if (Object.keys(update).length === 0) {
    throw new HttpError(400, 'At least one account field must be provided');
  }
  if (update.password && requireCurrentPassword && !update.currentPassword) {
    throw new HttpError(400, 'Current password is required to change your password');
  }
  if (update.currentPassword && !update.password) {
    throw new HttpError(400, 'Current password can only be provided when changing password');
  }

  return update;
}

export function validateAccountStatus(body) {
  requireObject(body);
  rejectUnknownFields(body, ['status']);
  if (!['ACTIVE', 'INACTIVE'].includes(body.status)) {
    throw new HttpError(400, 'Status must be ACTIVE or INACTIVE');
  }
  return { status: body.status };
}
