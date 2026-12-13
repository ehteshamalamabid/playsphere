import { Prisma } from '@prisma/client';
import { HttpError } from '../../utils/httpError.js';
import {
  lockStationCategoryRow,
  lockStationRow,
} from '../../lib/stationLock.js';
import {
  isPhase7SchemaReady,
  lockPaymentRow,
  lockReservationRow,
} from '../../lib/paymentLock.js';
import { calculateReservationEstimatedCost } from './reservation.pricing.js';
import { assertWithinBusinessHours } from '../../lib/businessHours.js';

const reservationSelect = (includeGuestDetails) => ({
  id: true,
  customerId: true,
  stationId: true,
  ...(includeGuestDetails ? { createdById: true, guestName: true, guestContact: true } : {}),
  startAt: true,
  endAt: true,
  hourlyRateSnapshot: true,
  estimatedCost: true,
  categoryNameSnapshot: true,
  status: true,
  cancelledAt: true,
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
  session: { select: { id: true, status: true } },
});

function canViewGuestDetails(role) {
  return role === 'OWNER' || role === 'EMPLOYEE';
}

function overlapWhere(stationId, startAt, endAt) {
  return {
    stationId,
    status: 'CONFIRMED',
    startAt: { lt: endAt },
    endAt: { gt: startAt },
  };
}

async function evaluateAvailability(prisma, { stationId, startAt, endAt }) {
  await assertWithinBusinessHours(prisma, startAt, endAt);
  const station = await prisma.station.findUnique({
    where: { id: stationId },
    select: { id: true, status: true },
  });
  if (!station) throw new HttpError(404, 'Station not found');
  if (station.status === 'MAINTENANCE' || station.status === 'INACTIVE') {
    return { available: false, reason: 'STATION_UNAVAILABLE' };
  }

  if (station.status === 'IN_USE') {
    const activeSessions = await prisma.gamingSession.findMany({
      where: { stationId, status: 'ACTIVE' },
      select: { estimatedEndAt: true },
    });
    if (activeSessions.length !== 1) {
      return { available: false, reason: 'SESSION_ESTIMATE_UNAVAILABLE' };
    }
    const estimatedEndAt = activeSessions[0].estimatedEndAt;
    const now = new Date();
    if (
      !(estimatedEndAt instanceof Date) ||
      !Number.isFinite(estimatedEndAt.getTime()) ||
      estimatedEndAt.getTime() <= now.getTime()
    ) {
      return { available: false, reason: 'SESSION_ESTIMATE_UNAVAILABLE' };
    }
    if (startAt.getTime() < estimatedEndAt.getTime()) {
      return { available: false, reason: 'SESSION_ESTIMATE_CONFLICT' };
    }
  }

  const conflict = await prisma.reservation.findFirst({
    where: overlapWhere(stationId, startAt, endAt),
    select: { id: true },
  });
  if (conflict) return { available: false, reason: 'RESERVATION_CONFLICT' };
  const phase7Ready = await isPhase7SchemaReady(prisma);
  if (!phase7Ready) {
    throw new HttpError(503, 'Required booking and payment migrations have not been applied');
  }
  const activeHold = await prisma.reservationHold.findFirst({
    where: {
      stationId,
      status: 'ACTIVE',
      expiresAt: { gt: new Date() },
      startAt: { lt: endAt },
      endAt: { gt: startAt },
    },
    select: { id: true },
  });
  if (activeHold) return { available: false, reason: 'RESERVATION_CONFLICT' };
  return { available: true };
}

async function getReservationForActor(prisma, actor, reservationId) {
  const where = { id: reservationId };
  if (actor.role === 'CUSTOMER') where.customerId = actor.id;
  const reservation = await prisma.reservation.findFirst({
    where,
    select: reservationSelect(canViewGuestDetails(actor.role)),
  });
  if (!reservation) throw new HttpError(404, 'Reservation not found');
  return reservation;
}

function availabilityError(reason) {
  const messages = {
    STATION_UNAVAILABLE: 'Station is under maintenance or inactive',
    SESSION_ESTIMATE_UNAVAILABLE: 'Station has no valid active-session end estimate',
    SESSION_ESTIMATE_CONFLICT: 'Reservation must start at or after the active session estimate',
    RESERVATION_CONFLICT: 'Reservation overlaps another confirmed reservation',
  };
  return new HttpError(409, messages[reason] || 'Station is not available for this reservation');
}

export function createReservationService(prisma, paymentService) {
  return {
    async checkAvailability(interval) {
      return prisma.$transaction((transaction) =>
        evaluateAvailability(transaction, interval),
      );
    },

    async createReservation(actor, input) {
      return prisma.$transaction(async (transaction) => {
        await lockStationRow(transaction, input.stationId);

        const now = new Date();
        if (input.startAt.getTime() <= now.getTime()) {
          throw new HttpError(400, 'startAt must be in the future');
        }

        let customerId = actor.role === 'CUSTOMER' ? actor.id : input.customerId ?? null;
        if (customerId) {
          const customer = await transaction.user.findFirst({
            where: { id: customerId, role: 'CUSTOMER', status: 'ACTIVE' },
            select: { id: true },
          });
          if (!customer) throw new HttpError(404, 'Active customer account not found');
        }

        const availability = await evaluateAvailability(transaction, input);
        if (!availability.available) throw availabilityError(availability.reason);

        const station = await transaction.station.findUnique({
          where: { id: input.stationId },
          select: {
            id: true,
            categoryId: true,
            hourlyRateOverride: true,
          },
        });
        if (!station) throw new HttpError(404, 'Station not found');

        const lockedCategory = await lockStationCategoryRow(
          transaction,
          station.categoryId,
        );
        if (lockedCategory.length !== 1) {
          throw new HttpError(404, 'Station category not found');
        }
        const category = await transaction.stationCategory.findUnique({
          where: { id: station.categoryId },
          select: { baseHourlyRate: true, name: true },
        });
        if (!category) throw new HttpError(404, 'Station category not found');

        const hourlyRateSnapshot = new Prisma.Decimal(
          (station.hourlyRateOverride ?? category.baseHourlyRate).toString(),
        );
        if (!hourlyRateSnapshot.isFinite() || !hourlyRateSnapshot.greaterThan(0)) {
          throw new HttpError(409, 'Station has no valid positive hourly rate');
        }
        const estimatedCost = calculateReservationEstimatedCost(
          hourlyRateSnapshot,
          input.startAt,
          input.endAt,
        );

        try {
          return await transaction.reservation.create({
            data: {
              stationId: input.stationId,
              customerId,
              createdById: actor.id,
              startAt: input.startAt,
              endAt: input.endAt,
              hourlyRateSnapshot,
              estimatedCost,
              categoryNameSnapshot: category.name,
              status: 'CONFIRMED',
              guestName: input.guestName ?? null,
              guestContact: input.guestContact ?? null,
              guestContactNormalized: input.guestContactNormalized ?? null,
            },
            select: reservationSelect(canViewGuestDetails(actor.role)),
          });
        } catch (error) {
          if (error.code === 'P2003') {
            throw new HttpError(404, 'Station or customer reference not found');
          }
          throw error;
        }
      });
    },

    async listReservations(actor, filters) {
      const where = { ...filters };
      if (actor.role === 'CUSTOMER') where.customerId = actor.id;
      return prisma.reservation.findMany({
        where,
        select: reservationSelect(canViewGuestDetails(actor.role)),
        orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
      });
    },

    async getReservation(actor, reservationId) {
      return getReservationForActor(prisma, actor, reservationId);
    },

    async cancelReservation(actor, reservationId) {
      return prisma.$transaction(async (transaction) => {
        const where = { id: reservationId };
        if (actor.role === 'CUSTOMER') where.customerId = actor.id;
        const initial = await transaction.reservation.findFirst({
          where,
          select: { id: true, stationId: true },
        });
        if (!initial) throw new HttpError(404, 'Reservation not found');

        await lockStationRow(transaction, initial.stationId);
        await lockReservationRow(transaction, reservationId);
        const existing = await transaction.reservation.findFirst({
          where,
          select: { id: true, status: true, startAt: true, stationId: true },
        });
        if (!existing) throw new HttpError(404, 'Reservation not found');
        if (existing.status !== 'CONFIRMED') {
          throw new HttpError(409, 'Only confirmed reservations can be cancelled');
        }

        const now = new Date();
        if (existing.startAt.getTime() <= now.getTime()) {
          throw new HttpError(409, 'Reservations cannot be cancelled after their scheduled start');
        }
        const activeLinkedSession = await transaction.gamingSession.findFirst({
          where: { reservationId, status: 'ACTIVE' },
          select: { id: true },
        });
        if (activeLinkedSession) {
          throw new HttpError(409, 'Reservation with an active gaming session cannot be cancelled');
        }
        const updateWhere = {
          id: reservationId,
          status: 'CONFIRMED',
          startAt: { gt: now },
        };
        if (actor.role === 'CUSTOMER') updateWhere.customerId = actor.id;
        const result = await transaction.reservation.updateMany({
          where: updateWhere,
          data: { status: 'CANCELLED', cancelledAt: now },
        });
        if (result.count !== 1) {
          throw new HttpError(409, 'Reservation is no longer eligible for cancellation');
        }

        if (!(await isPhase7SchemaReady(transaction))) {
          return getReservationForActor(transaction, actor, reservationId);
        }

        const paymentRows = await transaction.payment.findMany({
          where: {
            reservationId,
            kind: 'ADVANCE',
            verificationStatus: 'VERIFIED',
          },
          select: { id: true },
        });
        for (const payment of paymentRows) await lockPaymentRow(transaction, payment.id);
        const advancePayments = await transaction.payment.findMany({
          where: {
            reservationId,
            kind: 'ADVANCE',
            verificationStatus: 'VERIFIED',
          },
          include: { refunds: true },
        });
        for (const payment of advancePayments) {
          const refunded = payment.refunds
            .filter((refund) => ['APPROVED', 'PROCESSED'].includes(refund.status))
            .reduce((sum, refund) => sum.add(new Prisma.Decimal(refund.amount.toString())), new Prisma.Decimal(0));
          const refundable = new Prisma.Decimal(payment.amount.toString()).sub(refunded);
          if (actor.role === 'CUSTOMER') {
            if (refundable.greaterThan(0)) {
              await transaction.paymentAction.create({
                data: {
                  paymentId: payment.id,
                  reservationId,
                  actorId: actor.id,
                  action: 'FORFEITED',
                  details: 'Customer cancellation: advance is non-refundable',
                },
              });
            }
          } else if (refundable.greaterThan(0)) {
            const refund = await transaction.paymentRefund.create({
              data: {
                paymentId: payment.id,
                approvedById: actor.id,
                amount: refundable,
                method: payment.method,
                status: 'PROCESSED',
                requestKey: `cancel:${reservationId}:${payment.id}`,
                reference: null,
                reason: 'Cafe-initiated reservation cancellation: full advance refund',
                processedAt: now,
              },
            });
            await transaction.paymentAction.create({
              data: {
                paymentId: payment.id,
                refundId: refund.id,
                reservationId,
                actorId: actor.id,
                action: 'REFUND_PROCESSED',
                details: 'Café-initiated cancellation refunded the remaining advance',
              },
            });
            await transaction.payment.update({
              where: { id: payment.id },
              data: { status: 'REFUNDED' },
            });
          }
        }
        if (paymentService) {
          const targetStatus = await paymentService.refreshTargetStatus(transaction, { reservationId });
          const reservation = await getReservationForActor(transaction, actor, reservationId);
          return { ...reservation, aggregatePaymentStatus: targetStatus.summary.status };
        }
        return getReservationForActor(transaction, actor, reservationId);
      });
    },

    async markNoShow(actor, reservationId) {
      return prisma.$transaction(async (transaction) => {
        const initial = await transaction.reservation.findUnique({
          where: { id: reservationId },
          select: { id: true, stationId: true },
        });
        if (!initial) throw new HttpError(404, 'Reservation not found');

        await lockStationRow(transaction, initial.stationId);
        await lockReservationRow(transaction, reservationId);
        const existing = await transaction.reservation.findUnique({
          where: { id: reservationId },
          select: { id: true, status: true, startAt: true, stationId: true },
        });
        if (!existing) throw new HttpError(404, 'Reservation not found');
        if (existing.status !== 'CONFIRMED') {
          throw new HttpError(409, 'Only confirmed reservations can be marked as no-show');
        }
        if (existing.startAt.getTime() >= Date.now()) {
          throw new HttpError(409, 'Reservation cannot be marked as no-show before its scheduled start');
        }
        const linkedSession = await transaction.gamingSession.findFirst({
          where: { reservationId },
          select: { id: true },
        });
        if (linkedSession) {
          throw new HttpError(409, 'Reservation with a started gaming session cannot be marked as no-show');
        }
        const marked = await transaction.reservation.updateMany({
          where: { id: reservationId, status: 'CONFIRMED' },
          data: { status: 'NO_SHOW', cancelledAt: new Date() },
        });
        if (marked.count !== 1) {
          throw new HttpError(409, 'Reservation is no longer eligible for no-show processing');
        }
        if (!(await isPhase7SchemaReady(transaction))) {
          return getReservationForActor(transaction, actor, reservationId);
        }
        const paymentRows = await transaction.payment.findMany({
          where: { reservationId, kind: 'ADVANCE', verificationStatus: 'VERIFIED' },
          select: { id: true },
        });
        for (const payment of paymentRows) await lockPaymentRow(transaction, payment.id);
        const advancePayments = await transaction.payment.findMany({
          where: { reservationId, kind: 'ADVANCE', verificationStatus: 'VERIFIED' },
          select: { id: true },
        });
        for (const payment of advancePayments) {
          const existingAction = await transaction.paymentAction.findFirst({
            where: { paymentId: payment.id, reservationId, action: 'FORFEITED' },
            select: { id: true },
          });
          if (!existingAction) {
            await transaction.paymentAction.create({
              data: {
                paymentId: payment.id,
                reservationId,
                actorId: actor.id,
                action: 'FORFEITED',
                details: 'Reservation no-show: advance is forfeited',
              },
            });
          }
        }
        if (paymentService) {
          const targetStatus = await paymentService.refreshTargetStatus(transaction, { reservationId });
          const reservation = await getReservationForActor(transaction, actor, reservationId);
          return { ...reservation, aggregatePaymentStatus: targetStatus.summary.status };
        }
        return getReservationForActor(transaction, actor, reservationId);
      });
    },
  };
}
