import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  formatCafeDate,
  getRecentReservations,
  getUpcomingReservations,
} from '../src/utils/dashboardFormatters.js';

test('café date filters use the Asia/Dhaka calendar date', () => {
  assert.equal(formatCafeDate('2025-01-01T20:00:00.000Z'), '2025-01-02');
  assert.equal(formatCafeDate('not-a-date'), '');
});

test('upcoming reservation summary includes only future confirmed reservations in time order', () => {
  const now = Date.parse('2026-12-01T10:00:00.000Z');
  const reservations = [
    { id: 'later', status: 'CONFIRMED', startAt: '2026-12-02T10:00:00.000Z' },
    { id: 'cancelled', status: 'CANCELLED', startAt: '2026-12-01T12:00:00.000Z' },
    { id: 'past', status: 'CONFIRMED', startAt: '2026-11-30T12:00:00.000Z' },
    { id: 'sooner', status: 'CONFIRMED', startAt: '2026-12-01T11:00:00.000Z' },
  ];

  assert.deepEqual(
    getUpcomingReservations(reservations, now).map((reservation) => reservation.id),
    ['sooner', 'later'],
  );
});

test('recent reservation history excludes future confirmed bookings and sorts newest first', () => {
  const now = Date.parse('2026-12-01T10:00:00.000Z');
  const reservations = [
    { id: 'later-confirmed', status: 'CONFIRMED', startAt: '2026-12-02T10:00:00.000Z' },
    { id: 'past-confirmed', status: 'CONFIRMED', startAt: '2026-11-30T12:00:00.000Z' },
    { id: 'future-cancelled', status: 'CANCELLED', startAt: '2026-12-01T12:00:00.000Z' },
  ];

  assert.deepEqual(
    getRecentReservations(reservations, now).map((reservation) => reservation.id),
    ['future-cancelled', 'past-confirmed'],
  );
});
