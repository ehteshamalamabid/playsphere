import { getUpcomingReservations } from './dashboardFormatters.js';

function isWithinRange(value, days, now) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && (
    timestamp <= now &&
    (days === 'all' || timestamp >= now - Number(days) * 24 * 60 * 60 * 1000)
  );
}

function totalAmount(items) {
  return items.reduce((sum, item) => {
    const value = Number(item.amount);
    return Number.isFinite(value) && value > 0 ? sum + value : sum;
  }, 0);
}

function groupBy(items, keySelector) {
  const groups = new Map();
  for (const item of items) {
    const key = keySelector(item) || 'OTHER';
    const current = groups.get(key) || { count: 0, amount: 0 };
    current.count += 1;
    const amount = Number(item.amount);
    if (Number.isFinite(amount)) current.amount += amount;
    groups.set(key, current);
  }
  return [...groups.entries()].sort((a, b) => b[1].amount - a[1].amount);
}

export function buildOperationalReport(data, range, now = Date.now()) {
  const payments = data.payments.filter((payment) => isWithinRange(payment.createdAt, range, now));
  const refunds = data.refunds.filter((refund) => isWithinRange(refund.createdAt, range, now));
  const sessions = data.sessions.filter((session) => isWithinRange(session.endAt || session.startAt, range, now));
  const reservations = data.reservations.filter((reservation) => (
    isWithinRange(reservation.startAt, range, now)
  ));
  const verifiedPayments = payments.filter(
    (payment) => payment.verificationStatus === 'VERIFIED',
  );
  const processedRefunds = refunds.filter((refund) => refund.status === 'PROCESSED');
  return {
    payments,
    refunds,
    sessions,
    reservations,
    verifiedPayments,
    processedRefunds,
    grossVerified: totalAmount(verifiedPayments),
    refunded: totalAmount(processedRefunds),
    pending: payments.filter((payment) => (
      ['PENDING', 'LATE_MANUAL_HANDLING'].includes(payment.verificationStatus)
    )),
    upcomingReservations: getUpcomingReservations(data.reservations, now),
    sessionGroups: groupBy(sessions, (session) => session.status),
    paymentMethods: groupBy(verifiedPayments, (payment) => payment.method),
    refundMethods: groupBy(processedRefunds, (refund) => refund.method),
  };
}
