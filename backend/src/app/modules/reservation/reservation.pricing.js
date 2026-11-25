import { Prisma } from '@prisma/client';

const millisecondsPerHour = 60 * 60 * 1000;

export function calculateReservationEstimatedCost(
  hourlyRateSnapshot,
  startAt,
  endAt,
) {
  const durationMilliseconds = endAt.getTime() - startAt.getTime();
  if (!Number.isFinite(durationMilliseconds) || durationMilliseconds <= 0) {
    throw new RangeError('Reservation end time must be later than its start time');
  }

  const rate = new Prisma.Decimal(hourlyRateSnapshot.toString());
  if (!rate.isFinite() || !rate.greaterThan(0)) {
    throw new RangeError('Reservation hourly rate must be a positive decimal');
  }

  return rate
    .mul(durationMilliseconds)
    .div(millisecondsPerHour)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}
