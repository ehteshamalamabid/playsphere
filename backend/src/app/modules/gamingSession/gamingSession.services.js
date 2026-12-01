import { Prisma } from '@prisma/client';
import { HttpError } from '../../utils/httpError.js';
import {
  lockStationCategoryRow,
  lockStationRow,
} from '../../lib/stationLock.js';
import {
  lockReservationRow,
  lockSessionRow,
} from '../../lib/paymentLock.js';
import { calculateSessionAmounts } from './gamingSession.billing.js';

const sessionSelect = {
  id: true,
  stationId: true,
  customerId: true,
  reservationId: true,
  startedById: true,
  endedById: true,
  guestName: true,
  guestContact: true,
  startAt: true,
  endAt: true,
  estimatedEndAt: true,
  durationSeconds: true,
  durationMinutes: true,
  appliedHourlyRate: true,
  totalCharge: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  station: {
    select: {
      id: true,
      stationNumber: true,
      status: true,
    },
  },
  customer: {
    select: {
      id: true,
      name: true,
    },
  },
  reservation: {
    select: {
      id: true,
      status: true,
      startAt: true,
      endAt: true,
      customerId: true,
      guestName: true,
      guestContact: true,
      hourlyRateSnapshot: true,
      estimatedCost: true,
    },
  },
};

function reservationOverlapWhere(stationId, startAt, endAt, excludedReservationId) {
  return {
    stationId,
    status: 'CONFIRMED',
    startAt: { lt: endAt },
    endAt: { gt: startAt },
    ...(excludedReservationId ? { id: { not: excludedReservationId } } : {}),
  };
}

async function findReservationConflict(
  transaction,
  stationId,
  startAt,
  endAt,
  excludedReservationId,
) {
  return transaction.reservation.findFirst({
    where: reservationOverlapWhere(
      stationId,
      startAt,
      endAt,
      excludedReservationId,
    ),
    select: { id: true },
  });
}

function assertFutureEstimate(estimatedEndAt, startAt, now) {
  if (estimatedEndAt.getTime() <= now.getTime()) {
    throw new HttpError(400, 'estimatedEndAt must be later than the current time');
  }
  if (estimatedEndAt.getTime() <= startAt.getTime()) {
    throw new HttpError(400, 'estimatedEndAt must be later than session start');
  }
}

async function getActiveCustomer(transaction, customerId) {
  const customer = await transaction.user.findFirst({
    where: { id: customerId, role: 'CUSTOMER', status: 'ACTIVE' },
    select: { id: true },
  });
  if (!customer) throw new HttpError(404, 'Active customer account not found');
  return customer.id;
}

async function getSessionReservation(transaction, reservationId, stationId) {
  const reservation = await transaction.reservation.findUnique({
    where: { id: reservationId },
    select: {
      id: true,
      stationId: true,
      customerId: true,
      guestName: true,
      guestContact: true,
      status: true,
      hourlyRateSnapshot: true,
    },
  });
  if (!reservation) throw new HttpError(404, 'Reservation not found');
  if (reservation.status !== 'CONFIRMED') {
    throw new HttpError(409, 'Only confirmed reservations can start a session');
  }
  if (reservation.stationId !== stationId) {
    throw new HttpError(409, 'Reservation does not belong to this station');
  }
  if (
    !reservation.hourlyRateSnapshot ||
    !reservation.hourlyRateSnapshot.isFinite() ||
    !reservation.hourlyRateSnapshot.greaterThan(0)
  ) {
    throw new HttpError(409, 'Reservation has no valid stored hourly rate');
  }

  if (reservation.customerId) {
    return {
      reservation,
      hourlyRateSnapshot: reservation.hourlyRateSnapshot,
      customerId: await getActiveCustomer(transaction, reservation.customerId),
      guestName: null,
      guestContact: null,
    };
  }
  if (!reservation.guestName?.trim()) {
    throw new HttpError(409, 'Reservation is missing the required guest name');
  }
  return {
    reservation,
    hourlyRateSnapshot: reservation.hourlyRateSnapshot,
    customerId: null,
    guestName: reservation.guestName,
    guestContact: reservation.guestContact,
  };
}

function translateConstraintError(error) {
  if (error?.code === 'P2002') {
    throw new HttpError(409, 'Station already has an active session or reservation is linked');
  }
  if (error?.code === 'P2003') {
    throw new HttpError(404, 'A referenced record was not found');
  }
  throw error;
}

export function createGamingSessionService(prisma, paymentService) {
  async function getSessionOrThrow(sessionId) {
    const session = await prisma.gamingSession.findUnique({
      where: { id: sessionId },
      select: sessionSelect,
    });
    if (!session) throw new HttpError(404, 'Gaming session not found');
    return session;
  }

  async function runWithConstraintHandling(operation) {
    try {
      return await operation();
    } catch (error) {
      translateConstraintError(error);
    }
  }

  return {
    async startSession(actor, input) {
      return runWithConstraintHandling(() =>
        prisma.$transaction(async (transaction) => {
          const lockedStations = await lockStationRow(transaction, input.stationId);
          if (lockedStations.length === 0) throw new HttpError(404, 'Station not found');

          const station = await transaction.station.findUnique({
            where: { id: input.stationId },
            select: {
              id: true,
              status: true,
              categoryId: true,
            },
          });
          if (!station) throw new HttpError(404, 'Station not found');
          if (station.status !== 'AVAILABLE') {
            throw new HttpError(409, 'Only available stations can start a session');
          }

          const activeSession = await transaction.gamingSession.findFirst({
            where: { stationId: station.id, status: 'ACTIVE' },
            select: { id: true },
          });
          if (activeSession) {
            throw new HttpError(409, 'Station already has an active session');
          }

          const startedAt = new Date();
          assertFutureEstimate(input.estimatedEndAt, startedAt, startedAt);

          let customerId = null;
          let guestName = null;
          let guestContact = null;
          let reservationId = null;
          let reservationHourlyRate = null;

          if (input.reservationId) {
            await lockReservationRow(transaction, input.reservationId);
            const linked = await getSessionReservation(
              transaction,
              input.reservationId,
              station.id,
            );
            customerId = linked.customerId;
            guestName = linked.guestName;
            guestContact = linked.guestContact;
            reservationId = linked.reservation.id;
            reservationHourlyRate = linked.hourlyRateSnapshot;
          } else if (input.customerId) {
            customerId = await getActiveCustomer(transaction, input.customerId);
          } else {
            guestName = input.guestName;
            guestContact = input.guestContact ?? null;
          }

          const conflict = await findReservationConflict(
            transaction,
            station.id,
            startedAt,
            input.estimatedEndAt,
            reservationId,
          );
          if (conflict) {
            throw new HttpError(409, 'Session estimate overlaps a confirmed reservation');
          }

          let appliedHourlyRate;
          if (reservationHourlyRate) {
            appliedHourlyRate = new Prisma.Decimal(
              reservationHourlyRate.toString(),
            );
          } else {
            const lockedCategory = await lockStationCategoryRow(
              transaction,
              station.categoryId,
            );
            if (lockedCategory.length !== 1) {
              throw new HttpError(404, 'Station category not found');
            }
            const pricingStation = await transaction.station.findUnique({
              where: { id: station.id },
              select: {
                hourlyRateOverride: true,
                category: {
                  select: { baseHourlyRate: true },
                },
              },
            });
            if (!pricingStation) throw new HttpError(404, 'Station not found');
            appliedHourlyRate = new Prisma.Decimal(
              (
                pricingStation.hourlyRateOverride ??
                pricingStation.category.baseHourlyRate
              ).toString(),
            );
          }
          if (!appliedHourlyRate.isFinite() || !appliedHourlyRate.greaterThan(0)) {
            throw new HttpError(409, 'Station has no valid positive hourly rate');
          }

          const session = await transaction.gamingSession.create({
            data: {
              stationId: station.id,
              customerId,
              reservationId,
              startedById: actor.id,
              guestName,
              guestContact,
              startAt: startedAt,
              estimatedEndAt: input.estimatedEndAt,
              appliedHourlyRate,
              status: 'ACTIVE',
            },
            select: sessionSelect,
          });
          const stationUpdate = await transaction.station.updateMany({
            where: { id: station.id, status: 'AVAILABLE' },
            data: { status: 'IN_USE' },
          });
          if (stationUpdate.count !== 1) {
            throw new HttpError(409, 'Station is no longer available');
          }
          return session;
        }),
      );
    },

    async listActiveSessions(filters = {}) {
      return prisma.gamingSession.findMany({
        where: { ...filters, status: 'ACTIVE' },
        select: sessionSelect,
        orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      });
    },

    async listSessionHistory(filters = {}) {
      return prisma.gamingSession.findMany({
        where: { ...filters, status: 'COMPLETED' },
        select: sessionSelect,
        orderBy: [{ endAt: 'desc' }, { id: 'desc' }],
      });
    },

    async getSession(sessionId) {
      return getSessionOrThrow(sessionId);
    },

    async updateEstimatedEnd(sessionId, input) {
      return runWithConstraintHandling(() =>
        prisma.$transaction(async (transaction) => {
          const initial = await transaction.gamingSession.findUnique({
            where: { id: sessionId },
            select: { stationId: true, reservationId: true },
          });
          if (!initial) throw new HttpError(404, 'Gaming session not found');

          const lockedStations = await lockStationRow(transaction, initial.stationId);
          if (lockedStations.length === 0) throw new HttpError(404, 'Station not found');
          if (initial.reservationId) {
            await lockReservationRow(transaction, initial.reservationId);
          }
          await lockSessionRow(transaction, sessionId);

          const session = await transaction.gamingSession.findFirst({
            where: { id: sessionId, status: 'ACTIVE' },
            select: {
              id: true,
              stationId: true,
              reservationId: true,
              startAt: true,
            },
          });
          if (!session) throw new HttpError(409, 'Only active sessions can update their estimate');

          const now = new Date();
          assertFutureEstimate(input.estimatedEndAt, session.startAt, now);
          const conflict = await findReservationConflict(
            transaction,
            session.stationId,
            session.startAt,
            input.estimatedEndAt,
            session.reservationId,
          );
          if (conflict) {
            throw new HttpError(409, 'Session estimate overlaps a confirmed reservation');
          }

          const updated = await transaction.gamingSession.updateMany({
            where: { id: session.id, status: 'ACTIVE' },
            data: { estimatedEndAt: input.estimatedEndAt },
          });
          if (updated.count !== 1) {
            throw new HttpError(409, 'Gaming session is no longer active');
          }
          return transaction.gamingSession.findUnique({
            where: { id: session.id },
            select: sessionSelect,
          });
        }),
      );
    },

    async completeSession(actor, sessionId) {
      return runWithConstraintHandling(() =>
        prisma.$transaction(async (transaction) => {
          const initial = await transaction.gamingSession.findUnique({
            where: { id: sessionId },
            select: { stationId: true, reservationId: true },
          });
          if (!initial) throw new HttpError(404, 'Gaming session not found');

          const lockedStations = await lockStationRow(transaction, initial.stationId);
          if (lockedStations.length === 0) throw new HttpError(404, 'Station not found');
          if (initial.reservationId) {
            await lockReservationRow(transaction, initial.reservationId);
          }
          await lockSessionRow(transaction, sessionId);

          const session = await transaction.gamingSession.findFirst({
            where: { id: sessionId, status: 'ACTIVE' },
            select: {
              id: true,
              stationId: true,
              reservationId: true,
              startAt: true,
              appliedHourlyRate: true,
            },
          });
          if (!session) throw new HttpError(409, 'Only active sessions can be completed');
          if (
            !session.appliedHourlyRate ||
            !session.appliedHourlyRate.isFinite() ||
            !session.appliedHourlyRate.greaterThan(0)
          ) {
            throw new HttpError(409, 'Session is missing its snapshotted hourly rate');
          }

          const endedAt = new Date();
          const { durationMinutes, totalCharge } = calculateSessionAmounts(
            session.startAt,
            endedAt,
            session.appliedHourlyRate,
          );
          const updatedSession = await transaction.gamingSession.updateMany({
            where: { id: session.id, status: 'ACTIVE' },
            data: {
              status: 'COMPLETED',
              endAt: endedAt,
              durationMinutes,
              totalCharge,
              endedById: actor.id,
            },
          });
          if (updatedSession.count !== 1) {
            throw new HttpError(409, 'Gaming session is no longer active');
          }

          if (session.reservationId) {
            const completedReservation = await transaction.reservation.updateMany({
              where: {
                id: session.reservationId,
                status: 'CONFIRMED',
              },
              data: { status: 'COMPLETED' },
            });
            if (completedReservation.count !== 1) {
              throw new HttpError(
                409,
                'Linked reservation is no longer confirmed; session completion was not saved',
              );
            }
          }

          await transaction.station.updateMany({
            where: { id: session.stationId, status: 'IN_USE' },
            data: { status: 'AVAILABLE' },
          });
          const paymentSummary = paymentService && await paymentService.isSchemaReady()
            ? await paymentService.refreshTargetStatus(transaction, { sessionId: session.id })
            : null;
          const completed = await transaction.gamingSession.findUnique({
            where: { id: session.id },
            select: sessionSelect,
          });
          return paymentSummary
            ? { ...completed, aggregatePaymentStatus: paymentSummary.summary.status }
            : completed;
        }),
      );
    },
  };
}
