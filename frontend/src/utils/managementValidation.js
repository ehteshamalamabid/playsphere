import { categoryDescriptionError } from './categoryDescription.js';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const positiveRatePattern = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;

function validEmail(value) {
  return (
    typeof value === 'string' &&
    value.length <= 254 &&
    emailPattern.test(value.trim())
  );
}

function validPositiveRate(value) {
  return (
    typeof value === 'string' &&
    positiveRatePattern.test(value) &&
    !/^0(?:\.0{1,2})?$/.test(value)
  );
}

export function validateEmployeeCreation({ name, email, password, passwordConfirmation }) {
  const errors = {};
  const normalizedName = typeof name === 'string' ? name.trim() : '';

  if (!normalizedName || normalizedName.length > 100) {
    errors.name = 'Name must be between 1 and 100 characters.';
  }
  if (!validEmail(email)) errors.email = 'Enter a valid email address.';
  if (
    typeof password !== 'string' ||
    password.length < 8 ||
    new TextEncoder().encode(password).length > 72
  ) {
    errors.password = 'Password must be at least 8 characters and no more than 72 UTF-8 bytes.';
  }
  if (passwordConfirmation !== password) {
    errors.passwordConfirmation = 'Passwords do not match.';
  }
  return errors;
}

export function validateEmployeeDetails({ name, email }) {
  const errors = {};
  const normalizedName = typeof name === 'string' ? name.trim() : '';

  if (!normalizedName || normalizedName.length > 100) {
    errors.name = 'Name must be between 1 and 100 characters.';
  }
  if (!validEmail(email)) errors.email = 'Enter a valid email address.';
  return errors;
}

export function validateCategoryDetails({ name, baseHourlyRate, description }) {
  const errors = {};
  const normalizedName = typeof name === 'string' ? name.trim() : '';

  if (!normalizedName || normalizedName.length > 100) {
    errors.name = 'Category name must be between 1 and 100 characters.';
  }
  const descriptionError = categoryDescriptionError(description);
  if (descriptionError) errors.description = descriptionError;
  if (!validPositiveRate(baseHourlyRate)) {
    errors.baseHourlyRate = 'Enter a positive rate with up to 2 decimal places.';
  }
  return errors;
}

export function validateStationDetails({ stationNumber, categoryId, hourlyRateOverride }) {
  const errors = {};
  const normalizedNumber = typeof stationNumber === 'string' ? stationNumber.trim() : '';

  if (!normalizedNumber || normalizedNumber.length > 50) {
    errors.stationNumber = 'Station number must be between 1 and 50 characters.';
  }
  if (typeof categoryId !== 'string' || !categoryId.trim()) {
    errors.categoryId = 'Select a station category.';
  }
  if (hourlyRateOverride !== '' && !validPositiveRate(hourlyRateOverride)) {
    errors.hourlyRateOverride = 'Enter a positive rate with up to 2 decimal places, or leave blank.';
  }
  return errors;
}
