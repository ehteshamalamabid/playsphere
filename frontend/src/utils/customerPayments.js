export function filterCustomerPayments(payments, filter = '') {
  if (!Array.isArray(payments)) return [];
  return payments.filter(
    (payment) => payment !== null && typeof payment === 'object' &&
      (!filter || payment.status === filter || payment.verificationStatus === filter),
  );
}

export function getCustomerPaymentsState(payments, error = '') {
  if (error) return 'error';
  if (!Array.isArray(payments)) return 'loading';
  return payments.length === 0 ? 'empty' : 'populated';
}

export function isValidCustomerReservationList(reservations) {
  return Array.isArray(reservations) && reservations.every(
    (reservation) =>
      reservation !== null &&
      typeof reservation === 'object' &&
      typeof reservation.id === 'string' &&
      reservation.id.length > 0,
  );
}
