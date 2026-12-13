import { HttpError } from '../../utils/httpError.js';
import { normalizeContactNumber } from '../../lib/contactNumber.js';

export function validateCustomerSearch(query) {
  const unexpected = Object.keys(query).find((key) => !['q', 'type'].includes(key));
  if (unexpected) throw new HttpError(400, `Unexpected query parameter: ${unexpected}`);
  if (typeof query.q !== 'string' || query.q.trim().length < 2 || query.q.trim().length > 100) {
    throw new HttpError(400, 'q must be between 2 and 100 characters');
  }
  const type = query.type ?? 'all';
  if (!['all', 'registered', 'guest'].includes(type)) {
    throw new HttpError(400, 'type must be all, registered, or guest');
  }
  const value = query.q.trim();
  const digits = normalizeContactNumber(value);
  return { value, digits: digits.length >= 3 ? digits : '', type };
}
