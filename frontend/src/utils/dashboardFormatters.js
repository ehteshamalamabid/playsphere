const dateTimeFormatter = new Intl.DateTimeFormat('en-BD', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Dhaka',
});

const cafeDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const currencyFormatter = new Intl.NumberFormat('en-BD', {
  style: 'currency',
  currency: 'BDT',
  currencyDisplay: 'narrowSymbol',
  maximumFractionDigits: 2,
});

export function getUpcomingReservations(reservations, now = Date.now()) {
  return reservations
    .filter((reservation) => (
      reservation.status === 'CONFIRMED' &&
      Number.isFinite(Date.parse(reservation.startAt)) &&
      Date.parse(reservation.startAt) > now
    ))
    .sort((left, right) => Date.parse(left.startAt) - Date.parse(right.startAt));
}

export function getRecentReservations(reservations, now = Date.now()) {
  return reservations
    .filter((reservation) => (
      reservation.status !== 'CONFIRMED' || Date.parse(reservation.startAt) <= now
    ))
    .sort((left, right) => Date.parse(right.startAt) - Date.parse(left.startAt));
}

export function formatDateTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : dateTimeFormatter.format(date);
}

export function formatCafeDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(
    cafeDateFormatter.formatToParts(date).map(({ type, value: partValue }) => [type, partValue]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function formatMoney(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? currencyFormatter.format(amount) : 'Amount unavailable';
}
