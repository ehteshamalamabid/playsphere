const cafeDateTimeParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatDhakaDateTimeInput(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(
    cafeDateTimeParts.formatToParts(date).map(({ type, value: partValue }) => [type, partValue]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function dhakaDateTimeInputToIso(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    return null;
  }
  const date = new Date(`${value}:00+06:00`);
  if (Number.isNaN(date.getTime()) || formatDhakaDateTimeInput(date) !== value) return null;
  return date.toISOString();
}

export function getReservationIntervalErrors(startInput, endInput, now = Date.now()) {
  const errors = {};
  const startAt = dhakaDateTimeInputToIso(startInput);
  const endAt = dhakaDateTimeInputToIso(endInput);

  if (!startAt) errors.startAt = 'Enter a valid start time in Asia/Dhaka.';
  if (!endAt) errors.endAt = 'Enter a valid end time in Asia/Dhaka.';
  if (!startAt || !endAt) return errors;

  const duration = Date.parse(endAt) - Date.parse(startAt);
  if (Date.parse(startAt) <= now) errors.startAt = 'Start time must be in the future.';
  if (duration < 30 * 60 * 1000 || duration > 5 * 60 * 60 * 1000) {
    errors.endAt = 'Reservation duration must be between 30 minutes and 5 hours.';
  }
  return errors;
}
