import { Prisma } from '@prisma/client';

const millisecondsPerMinute = 60 * 1000;
const millisecondsPerHour = 60 * millisecondsPerMinute;

export function calculateSessionAmounts(startAt, endAt, appliedHourlyRate) {
  const elapsedMilliseconds = endAt.getTime() - startAt.getTime();
  if (!Number.isFinite(elapsedMilliseconds) || elapsedMilliseconds <= 0) {
    throw new RangeError('Session end time must be later than its start time');
  }

  const rate = new Prisma.Decimal(appliedHourlyRate.toString());
  if (!rate.isFinite() || !rate.greaterThan(0)) {
    throw new RangeError('Applied hourly rate must be a positive decimal');
  }

  const durationMinutes = new Prisma.Decimal(elapsedMilliseconds)
    .div(millisecondsPerMinute)
    .toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
  const totalCharge = rate
    .mul(elapsedMilliseconds)
    .div(millisecondsPerHour)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  return { durationMinutes, totalCharge };
}
