import { HttpError } from '../utils/httpError.js';

const timezone = 'Asia/Dhaka';
const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: timezone,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: timezone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getCafeTime(date) {
  return timeFormatter.format(date);
}

export function isWithinBusinessHours(hours, startAt, endAt) {
  if (!hours) return false;
  const startDate = dateFormatter.format(startAt);
  const endDate = dateFormatter.format(endAt);
  return startDate === endDate &&
    getCafeTime(startAt) >= hours.opensAt &&
    getCafeTime(endAt) <= hours.closesAt;
}

export async function assertWithinBusinessHours(prisma, startAt, endAt) {
  if (typeof prisma.$queryRaw === 'function') {
    const [schema] = await prisma.$queryRaw`
      SELECT to_regclass('"BusinessHours"') IS NOT NULL AS ready
    `;
    if (!schema?.ready) {
      throw new HttpError(503, 'Business Hours migration has not been applied');
    }
  }
  const hours = await prisma.businessHours.findUnique({ where: { id: 'cafe' } });
  if (!hours) {
    throw new HttpError(409, 'Business hours are not configured. Please contact the café before booking.');
  }
  if (!isWithinBusinessHours(hours, startAt, endAt)) {
    throw new HttpError(
      409,
      `Reservations must be within café hours (${hours.opensAt}–${hours.closesAt} Asia/Dhaka).`,
    );
  }
  return hours;
}

export function validateBusinessHoursInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be an object');
  }
  const fields = Object.keys(body);
  if (fields.some((field) => !['opensAt', 'closesAt'].includes(field))) {
    throw new HttpError(400, 'Only opensAt and closesAt are accepted');
  }
  const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!timePattern.test(body.opensAt) || !timePattern.test(body.closesAt)) {
    throw new HttpError(400, 'Opening and closing times must use 24-hour HH:mm format');
  }
  if (body.opensAt >= body.closesAt) {
    throw new HttpError(400, 'Closing time must be later than opening time');
  }
  return { opensAt: body.opensAt, closesAt: body.closesAt };
}
