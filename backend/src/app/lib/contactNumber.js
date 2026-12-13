import { HttpError } from '../utils/httpError.js';

export function normalizeContactNumber(value) {
  if (typeof value !== 'string') return '';
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('00880')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return `880${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith('1')) return `880${digits}`;
  return digits;
}

export function contactNumberSearchTerms(value) {
  const digits = typeof value === 'string' ? value.replace(/\D/g, '') : '';
  if (!digits) return [];
  const normalized = normalizeContactNumber(digits);
  const terms = new Set([digits, normalized]);

  if (digits.startsWith('0') && digits.length > 1) terms.add(digits.slice(1));
  if (digits.startsWith('880') && digits.length > 3) {
    const localDigits = digits.slice(3);
    terms.add(localDigits);
    terms.add(`0${localDigits}`);
  }
  if (normalized.startsWith('8801') && normalized.length === 13) {
    const localDigits = normalized.slice(3);
    terms.add(localDigits);
    terms.add(`0${localDigits}`);
  }

  return [...terms].filter(Boolean);
}

export function validateContactNumber(value, fieldName = 'contactNumber') {
  if (value === null || (typeof value === 'string' && value.trim() === '')) return null;
  const normalized = normalizeContactNumber(value);
  if (normalized.length < 7 || normalized.length > 15) {
    throw new HttpError(400, `${fieldName} must contain between 7 and 15 digits`);
  }
  return normalized;
}
