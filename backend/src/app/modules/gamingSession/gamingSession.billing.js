import { Prisma } from '@prisma/client';

const millisecondsPerMinute = 60 * 1000;
const millisecondsPerBlock = 30 * millisecondsPerMinute;

export function getBillableBlocks(startAt, endAt) {
  const elapsedMilliseconds = endAt.getTime() - startAt.getTime();
  if (!Number.isFinite(elapsedMilliseconds) || elapsedMilliseconds < 0) {
    throw new RangeError('Session end time cannot be earlier than its start time');
  }
  return Math.ceil(elapsedMilliseconds / millisecondsPerBlock);
}

export function calculateSessionAmounts(startAt, endAt, appliedHourlyRate, estimatedEndAt = null) {
  const elapsedMilliseconds = endAt.getTime() - startAt.getTime();
  if (!Number.isFinite(elapsedMilliseconds) || elapsedMilliseconds < 0) {
    throw new RangeError('Session end time cannot be earlier than its start time');
  }

  const rate = new Prisma.Decimal(appliedHourlyRate.toString());
  if (!rate.isFinite() || !rate.greaterThan(0)) {
    throw new RangeError('Applied hourly rate must be a positive decimal');
  }

  const durationMinutes = new Prisma.Decimal(elapsedMilliseconds)
    .div(millisecondsPerMinute)
    .toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
  const actualBlocks = getBillableBlocks(startAt, endAt);
  const estimatedBlocks = estimatedEndAt instanceof Date &&
    Number.isFinite(estimatedEndAt.getTime()) &&
    estimatedEndAt.getTime() > startAt.getTime()
    ? getBillableBlocks(startAt, estimatedEndAt)
    : null;
  const billableBlocks = Math.max(actualBlocks, estimatedBlocks ?? 0);
  const calculatedCharge = rate
    .mul(billableBlocks)
    .div(2)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  const totalCharge = calculatedCharge
    .div(5)
    .floor()
    .mul(5)
    .toDecimalPlaces(2);

  return {
    durationMinutes,
    actualBlocks,
    estimatedBlocks,
    billableBlocks,
    calculatedCharge,
    totalCharge,
    chargeBasis: estimatedBlocks !== null && estimatedBlocks > actualBlocks ? 'ESTIMATED' : 'ACTUAL',
  };
}
