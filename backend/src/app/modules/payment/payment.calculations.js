import { Prisma } from '@prisma/client';

export function asDecimal(value) {
  const decimal = new Prisma.Decimal(value?.toString?.() ?? value);
  if (!decimal.isFinite()) throw new RangeError('Invalid decimal amount');
  return decimal;
}

export function reservationAdvance(estimatedCost) {
  const cost = asDecimal(estimatedCost);
  if (!cost.greaterThan(0)) throw new RangeError('Estimated cost must be positive');
  return cost.mul(30).div(100).toDecimalPlaces(2);
}

export function calculatePaymentSummary(totalRequired, allocations, refunds = []) {
  const total = asDecimal(totalRequired);
  const paid = allocations.reduce((sum, allocation) => {
    if (allocation.payment?.verificationStatus !== 'VERIFIED') return sum;
    return sum.add(asDecimal(allocation.amount));
  }, new Prisma.Decimal(0));
  const refunded = refunds.reduce((sum, refund) => {
    if (refund.status !== 'PROCESSED') return sum;
    return sum.add(asDecimal(refund.amount));
  }, new Prisma.Decimal(0));
  const netPaid = paid.sub(refunded);
  const outstanding = total.sub(netPaid);
  let status = 'PENDING';
  if (refunded.greaterThan(0)) {
    status = refunded.greaterThanOrEqualTo(paid)
      ? 'REFUNDED'
      : 'PARTIALLY_REFUNDED';
  } else if (paid.greaterThanOrEqualTo(total)) {
    status = 'PAID';
  } else if (paid.greaterThan(0)) {
    status = 'PARTIALLY_PAID';
  }
  return {
    allocated: paid.toDecimalPlaces(2),
    refunded: refunded.toDecimalPlaces(2),
    outstanding: outstanding.greaterThan(0) ? outstanding.toDecimalPlaces(2) : new Prisma.Decimal(0),
    status,
  };
}
