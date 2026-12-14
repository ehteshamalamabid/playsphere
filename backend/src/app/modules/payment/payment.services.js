import { createHash, timingSafeEqual } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { HttpError } from '../../utils/httpError.js';
import { isTransactionConflict } from '../../utils/transactionErrors.js';
import { lockStationRow, lockStationCategoryRow } from '../../lib/stationLock.js';
import { hasActiveHoldOverlap } from '../../lib/reservationHold.js';
import {
  isPhase7SchemaReady,
  lockHoldRow,
  lockPaymentRow,
  lockReservationRow,
  lockSessionRow,
} from '../../lib/paymentLock.js';
import { calculateReservationEstimatedCost } from '../reservation/reservation.pricing.js';
import { assertWithinBusinessHours } from '../../lib/businessHours.js';
import { calculateSessionAmounts } from '../gamingSession/gamingSession.billing.js';
import {
  asDecimal,
  calculatePaymentSummary,
  reservationAdvance,
} from './payment.calculations.js';

const holdDurationMs = 10 * 60 * 1000;
const hashGuestToken = (token) => createHash('sha256').update(token).digest('hex');

function guestTokenMatches(savedHash, token) {
  if (typeof savedHash !== 'string' || typeof token !== 'string') return false;
  const providedHash = Buffer.from(hashGuestToken(token), 'hex');
  const expectedHash = Buffer.from(savedHash, 'hex');
  return expectedHash.length === providedHash.length &&
    timingSafeEqual(expectedHash, providedHash);
}

async function findRequestHold(transaction, input, actor, requestOptions) {
  if (!requestOptions.requestKey) return null;
  const previous = await transaction.reservationHold.findUnique({
    where: { requestKey: requestOptions.requestKey },
  });
  if (!previous) return null;
  const sameInterval = previous.stationId === input.stationId &&
    previous.startAt.getTime() === input.startAt.getTime() &&
    previous.endAt.getTime() === input.endAt.getTime();
  let sameIdentity = false;
  if (actor.role === 'GUEST') {
    sameIdentity = previous.customerId === null &&
      previous.guestName === input.guestName &&
      previous.guestContact === input.guestContact &&
      guestTokenMatches(previous.guestAccessTokenHash, requestOptions.accessToken);
  } else if (actor.role === 'CUSTOMER') {
    sameIdentity = previous.customerId === actor.id &&
      previous.guestName === null &&
      previous.guestContact === null;
  } else {
    sameIdentity = previous.createdById === actor.id &&
      previous.customerId === (input.customerId ?? null) &&
      previous.guestName === (input.guestName ?? null) &&
      previous.guestContact === (input.guestContact ?? null);
  }
  const sameRequest = sameInterval && sameIdentity;
  if (!sameRequest) {
    throw new HttpError(409, 'This booking request key has already been used');
  }
  return previous;
}

const paymentSelect = {
  id: true,
  reservationId: true,
  sessionId: true,
  holdId: true,
  recordedById: true,
  verifiedById: true,
  amount: true,
  method: true,
  kind: true,
  status: true,
  verificationStatus: true,
  paidAt: true,
  verifiedAt: true,
  reference: true,
  verificationNote: true,
  createdAt: true,
  updatedAt: true,
  hold: {
    select: {
      status: true,
      expiresAt: true,
      reservationId: true,
    },
  },
};
const pendingVerificationWhere = {
  OR: [
    { verificationStatus: 'PENDING' },
    {
      verificationStatus: 'LATE_MANUAL_HANDLING',
      status: { not: 'REFUNDED' },
    },
  ],
};

function overlapWhere(stationId, startAt, endAt) {
  return {
    stationId,
    status: 'CONFIRMED',
    startAt: { lt: endAt },
    endAt: { gt: startAt },
  };
}

function conflictFromPrisma(error) {
  if (error?.code === 'P2002') {
    throw new HttpError(409, 'Duplicate payment reference or request key');
  }
  if (isTransactionConflict(error)) {
    throw new HttpError(409, 'A conflicting payment operation was processed concurrently');
  }
  throw error;
}

function amountToCents(value) {
  const cents = asDecimal(value).mul(100);
  if (!cents.isInteger()) throw new RangeError('Payment allocation must be a whole-cent amount');
  return BigInt(cents.toFixed(0));
}

function centsToAmount(cents) {
  return new Prisma.Decimal(cents.toString()).div(100).toDecimalPlaces(2);
}

function targetRefundCents(refund, allocations, targetAllocationIds) {
  const paymentAllocations = allocations.map((allocation) => ({
    ...allocation,
    cents: amountToCents(allocation.amount),
  }));
  const allocatedCents = paymentAllocations.reduce((sum, item) => sum + item.cents, 0n);
  const refundCents = amountToCents(refund.amount);
  if (refundCents > allocatedCents) {
    throw new RangeError('A processed refund exceeds its verified payment allocations');
  }
  if (allocatedCents === 0n) return 0n;

  const shares = paymentAllocations.map((item) => (
    (refundCents * item.cents) / allocatedCents
  ));
  let remainingCents = refundCents - shares.reduce((sum, share) => sum + share, 0n);
  for (let index = 0; remainingCents > 0n; index = (index + 1) % shares.length) {
    shares[index] += 1n;
    remainingCents -= 1n;
  }
  return paymentAllocations.reduce(
    (sum, item, index) => sum + (targetAllocationIds.has(item.id) ? shares[index] : 0n),
    0n,
  );
}

function requireStaff(actor) {
  if (!['OWNER', 'EMPLOYEE'].includes(actor.role)) {
    throw new HttpError(403, 'You are not authorized');
  }
}

async function transactionPayments(prisma, clauses) {
  if (clauses.length === 0) return [];
  return prisma.payment.findMany({
    where: {
      OR: clauses,
      verificationStatus: { in: ['PENDING', 'LATE_MANUAL_HANDLING'] },
    },
    select: {
      id: true,
      amount: true,
      method: true,
      reference: true,
      verificationStatus: true,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
}

export function createPaymentService(prisma) {
  async function requireSchema(transaction) {
    if (!(await isPhase7SchemaReady(transaction))) {
      throw new HttpError(503, 'Phase 7 payment migration has not been applied');
    }
  }

  async function lockTarget(transaction, target) {
    let reservationId = target.reservationId ?? null;
    let sessionId = target.sessionId ?? null;
    const initialTarget = reservationId
      ? await transaction.reservation.findUnique({
          where: { id: reservationId },
          select: { id: true, stationId: true },
        })
      : sessionId
        ? await transaction.gamingSession.findUnique({
            where: { id: sessionId },
            select: { id: true, stationId: true },
          })
        : null;
    if (reservationId && !initialTarget) throw new HttpError(404, 'Reservation not found');
    if (sessionId && !initialTarget) throw new HttpError(404, 'Gaming session not found');
    if (!initialTarget) throw new HttpError(409, 'Payment has no valid allocation target');

    await lockStationRow(transaction, initialTarget.stationId);

    if (reservationId) {
      const reservation = await transaction.reservation.findUnique({
        where: { id: reservationId },
        select: { id: true, session: { select: { id: true } } },
      });
      if (!reservation) throw new HttpError(404, 'Reservation not found');
      sessionId = reservation.session?.id ?? null;
    } else {
      const session = await transaction.gamingSession.findUnique({
        where: { id: sessionId },
        select: { id: true, reservationId: true },
      });
      if (!session) throw new HttpError(404, 'Gaming session not found');
      reservationId = session.reservationId;
    }
    if (reservationId) {
      await lockReservationRow(transaction, reservationId);
    }
    if (sessionId) {
      await lockSessionRow(transaction, sessionId);
    }
    return { reservationId, sessionId };
  }

  async function loadTarget(transaction, target) {
    let reservation;
    let session;
    if (target.reservationId) {
      reservation = await transaction.reservation.findUnique({
        where: { id: target.reservationId },
        select: {
          id: true,
          status: true,
          estimatedCost: true,
          session: {
            select: {
              id: true,
              reservationId: true,
              totalCharge: true,
              status: true,
              startAt: true,
              endAt: true,
              estimatedEndAt: true,
              appliedHourlyRate: true,
              actualBillableBlocks: true,
              estimatedBillableBlocks: true,
              billableBlocks: true,
              calculatedCharge: true,
            },
          },
        },
      });
      if (!reservation) throw new HttpError(404, 'Reservation not found');
      session = reservation.session;
    } else {
      session = await transaction.gamingSession.findUnique({
        where: { id: target.sessionId },
        select: {
          id: true,
          reservationId: true,
          totalCharge: true,
          status: true,
          startAt: true,
          endAt: true,
          estimatedEndAt: true,
          appliedHourlyRate: true,
          actualBillableBlocks: true,
          estimatedBillableBlocks: true,
          billableBlocks: true,
          calculatedCharge: true,
          reservation: { select: { id: true, estimatedCost: true } },
        },
      });
      if (!session) throw new HttpError(404, 'Gaming session not found');
      reservation = session.reservation;
    }
    const total = session
      ? session.status === 'ACTIVE'
        ? calculateSessionAmounts(
            session.startAt,
            new Date(),
            session.appliedHourlyRate,
            session.estimatedEndAt,
          ).totalCharge
        : session.totalCharge
      : reservation?.estimatedCost;
    if (total === null || total === undefined) {
      throw new HttpError(409, 'The target has no calculated payable amount');
    }
    return {
      reservation,
      session,
      total: asDecimal(total),
      reservationId: reservation?.id ?? null,
      sessionId: session?.id ?? null,
    };
  }

  async function targetAllocations(transaction, targetInfo) {
    const clauses = [];
    if (targetInfo.reservationId) clauses.push({ reservationId: targetInfo.reservationId });
    if (targetInfo.sessionId) clauses.push({ sessionId: targetInfo.sessionId });
    return transaction.paymentAllocation.findMany({
      where: { OR: clauses },
      include: { payment: { select: { id: true, amount: true, verificationStatus: true } } },
    });
  }

  async function targetRefunds(transaction, allocations) {
    const verifiedAllocations = allocations.filter(
      (allocation) => allocation.payment?.verificationStatus === 'VERIFIED',
    );
    const paymentIds = [...new Set(verifiedAllocations.map((allocation) => allocation.paymentId))];
    if (paymentIds.length === 0) return [];
    const [refunds, allAllocations] = await Promise.all([
      transaction.paymentRefund.findMany({
        where: {
          paymentId: { in: paymentIds },
          status: 'PROCESSED',
          payment: { verificationStatus: 'VERIFIED' },
        },
        select: { id: true, paymentId: true, amount: true, status: true },
      }),
      transaction.paymentAllocation.findMany({
        where: {
          paymentId: { in: paymentIds },
          payment: { verificationStatus: 'VERIFIED' },
        },
        select: { id: true, paymentId: true, amount: true },
        orderBy: { id: 'asc' },
      }),
    ]);
    const allocationsByPayment = new Map();
    for (const allocation of allAllocations) {
      const paymentAllocations = allocationsByPayment.get(allocation.paymentId) || [];
      paymentAllocations.push(allocation);
      allocationsByPayment.set(allocation.paymentId, paymentAllocations);
    }
    const targetIds = new Set(verifiedAllocations.map((allocation) => allocation.id));
    const targetRefunds = [];
    for (const refund of refunds) {
      const paymentAllocations = allocationsByPayment.get(refund.paymentId) || [];
      const targetCents = targetRefundCents(refund, paymentAllocations, targetIds);
      if (targetCents > 0n) {
        targetRefunds.push({
          amount: centsToAmount(targetCents),
          status: refund.status,
        });
      }
    }
    return targetRefunds;
  }

  async function getSummary(transaction, targetInfo) {
    const allocations = await targetAllocations(transaction, targetInfo);
    const refunds = await targetRefunds(transaction, allocations);
    return calculatePaymentSummary(targetInfo.total, allocations, refunds);
  }

  async function refreshTargetStatus(transaction, target) {
    const targetInfo = await loadTarget(transaction, target);
    const summary = await getSummary(transaction, targetInfo);
    return { ...targetInfo, summary };
  }

  async function availablePaymentAmount(transaction, payment) {
    const allocations = await transaction.paymentAllocation.findMany({
      where: { paymentId: payment.id },
      select: { amount: true },
    });
    const allocated = allocations.reduce(
      (total, allocation) => total.add(asDecimal(allocation.amount)),
      new Prisma.Decimal(0),
    );
    return asDecimal(payment.amount).sub(allocated);
  }

  async function allocatePayment(transaction, payment, target) {
    const targetInfo = await loadTarget(transaction, target);
    const summary = await getSummary(transaction, targetInfo);
    const amountAvailable = await availablePaymentAmount(transaction, payment);
    const amount = asDecimal(payment.amount);
    if (amount.greaterThan(amountAvailable)) {
      throw new HttpError(409, 'Payment has already been fully or partially allocated');
    }
    if (amount.greaterThan(summary.outstanding)) {
      throw new HttpError(409, 'Payment amount exceeds the target outstanding balance');
    }
    const allocation = await transaction.paymentAllocation.create({
      data: {
        paymentId: payment.id,
        reservationId: target.reservationId ? targetInfo.reservationId : null,
        sessionId: target.sessionId ? targetInfo.sessionId : null,
        amount,
      },
    });
    await transaction.paymentAction.create({
      data: {
        paymentId: payment.id,
        reservationId: targetInfo.reservationId,
        sessionId: targetInfo.sessionId,
        actorId: payment.verifiedById ?? payment.recordedById ?? null,
        action: 'ALLOCATED',
        details: `Allocated ${amount.toFixed(2)} BDT`,
      },
    });
    const targetStatus = await refreshTargetStatus(transaction, {
      reservationId: targetInfo.reservationId,
      sessionId: targetInfo.sessionId,
    });
    return { allocation, ...targetStatus };
  }

  async function expireHoldTransaction(transaction, hold, actorId) {
    const now = new Date();
    const expired = await transaction.reservationHold.updateMany({
      where: { id: hold.id, status: 'ACTIVE', expiresAt: { lte: now } },
      data: { status: 'EXPIRED' },
    });
    if (expired.count !== 1) return false;
    const pending = await transaction.payment.findMany({
      where: { holdId: hold.id, verificationStatus: 'PENDING' },
      select: { id: true },
    });
    for (const payment of pending) {
      const updated = await transaction.payment.updateMany({
        where: { id: payment.id, verificationStatus: 'PENDING' },
        data: { verificationStatus: 'LATE_MANUAL_HANDLING' },
      });
      if (updated.count === 1) {
        await transaction.paymentAction.create({
          data: {
            paymentId: payment.id,
            holdId: hold.id,
            actorId,
            action: 'MANUAL_HANDLING',
            details: 'Unverified payment proof remained after hold expiration',
          },
        });
      }
    }
    await transaction.paymentAction.create({
      data: {
        holdId: hold.id,
        actorId,
        action: 'HOLD_EXPIRED',
        details: 'Reservation hold expired after ten minutes',
      },
    });
    return true;
  }

  async function execute(operation) {
    try {
      return await operation();
    } catch (error) {
      conflictFromPrisma(error);
    }
  }

  async function expireStationHolds(stationId) {
    return execute(() => prisma.$transaction(async (transaction) => {
      await requireSchema(transaction);
      const holds = await transaction.reservationHold.findMany({
        where: {
          stationId,
          status: 'ACTIVE',
          expiresAt: { lte: new Date() },
        },
        select: { id: true, createdById: true },
      });
      holds.sort((left, right) => left.id.localeCompare(right.id));
      let expiredCount = 0;
      for (const hold of holds) {
        await lockHoldRow(transaction, hold.id);
        if (await expireHoldTransaction(transaction, hold, hold.createdById)) expiredCount += 1;
      }
      return expiredCount;
    }));
  }

  return {
    refreshTargetStatus,
    async isSchemaReady() {
      return isPhase7SchemaReady(prisma);
    },
    async expireHolds() {
      return execute(() => prisma.$transaction(async (transaction) => {
        await requireSchema(transaction);
        const holds = await transaction.reservationHold.findMany({
          where: { status: 'ACTIVE', expiresAt: { lte: new Date() } },
          select: { id: true, createdById: true },
        });
        holds.sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
        let expiredCount = 0;
        for (const hold of holds) {
          await lockHoldRow(transaction, hold.id);
          if (await expireHoldTransaction(transaction, hold, hold.createdById)) expiredCount += 1;
        }
        return { expiredCount };
      }));
    },

    async createHold(actor, input, guestOptions = {}) {
      await expireStationHolds(input.stationId);
      return execute(() => prisma.$transaction(async (transaction) => {
        await requireSchema(transaction);
        const existing = await findRequestHold(transaction, input, actor, guestOptions);
        if (existing) return existing;
        await lockStationRow(transaction, input.stationId);
        const committedDuringLock = await findRequestHold(transaction, input, actor, guestOptions);
        if (committedDuringLock) return committedDuringLock;
        await assertWithinBusinessHours(transaction, input.startAt, input.endAt);
        const now = new Date();
        const station = await transaction.station.findUnique({
          where: { id: input.stationId },
          select: { id: true, status: true, categoryId: true, hourlyRateOverride: true },
        });
        if (!station) throw new HttpError(404, 'Station not found');
        if (station.status === 'MAINTENANCE' || station.status === 'INACTIVE') {
          throw new HttpError(409, 'Station is under maintenance or inactive');
        }
        if (input.startAt.getTime() <= now.getTime()) throw new HttpError(400, 'startAt must be in the future');
        if (station.status === 'IN_USE') {
          const activeSessions = await transaction.gamingSession.findMany({
            where: { stationId: station.id, status: 'ACTIVE' },
            select: { estimatedEndAt: true },
          });
          if (activeSessions.length !== 1) {
            throw new HttpError(409, 'Station has no valid active-session end estimate');
          }
          const estimatedEndAt = activeSessions[0].estimatedEndAt;
          if (
            !(estimatedEndAt instanceof Date) ||
            !Number.isFinite(estimatedEndAt.getTime()) ||
            estimatedEndAt.getTime() <= now.getTime()
          ) {
            throw new HttpError(409, 'Station has no valid active-session end estimate');
          }
          if (input.startAt.getTime() < estimatedEndAt.getTime()) {
            throw new HttpError(409, 'Reservation must start at or after the active session estimate');
          }
        }
        if (await transaction.reservation.findFirst({
          where: overlapWhere(station.id, input.startAt, input.endAt),
          select: { id: true },
        })) throw new HttpError(409, 'Reservation overlaps a confirmed reservation');
        if (await hasActiveHoldOverlap(
          transaction,
          station.id,
          input.startAt,
          input.endAt,
        )) throw new HttpError(409, 'Reservation overlaps an active payment hold');

        const customerId = actor?.role === 'CUSTOMER' ? actor.id : input.customerId ?? null;
        if (customerId) {
          const customer = await transaction.user.findFirst({
            where: { id: customerId, role: 'CUSTOMER', status: 'ACTIVE' },
            select: { id: true },
          });
          if (!customer) throw new HttpError(404, 'Active customer account not found');
        }
        await lockStationCategoryRow(transaction, station.categoryId);
        const category = await transaction.stationCategory.findUnique({
          where: { id: station.categoryId },
          select: { baseHourlyRate: true, name: true },
        });
        if (!category) throw new HttpError(404, 'Station category not found');
        const rate = new Prisma.Decimal(
          (station.hourlyRateOverride ?? category.baseHourlyRate).toString(),
        );
        if (!rate.isFinite() || !rate.greaterThan(0)) {
          throw new HttpError(409, 'Station has no valid positive hourly rate');
        }
        const estimatedCost = calculateReservationEstimatedCost(rate, input.startAt, input.endAt);
        const hold = await transaction.reservationHold.create({
          data: {
            stationId: station.id,
            customerId,
            createdById: actor?.id ?? null,
            requestKey: guestOptions.requestKey ?? null,
            guestAccessTokenHash: guestOptions.accessToken
              ? hashGuestToken(guestOptions.accessToken)
              : null,
            startAt: input.startAt,
            endAt: input.endAt,
            hourlyRateSnapshot: rate,
            estimatedCost,
            categoryNameSnapshot: category.name,
            advanceAmount: reservationAdvance(estimatedCost),
            status: 'ACTIVE',
            createdAt: now,
            expiresAt: new Date(now.getTime() + holdDurationMs),
            guestName: input.guestName ?? null,
            guestContact: input.guestContact ?? null,
            guestContactNormalized: input.guestContactNormalized ?? null,
          },
        });
        return {
          ...hold,
          paymentInstructions: 'Send the advance using the selected payment method and submit its transaction reference before the hold expires.',
        };
      }));
    },

    async createGuestHold(input, requestKey, accessToken) {
      return this.createHold(
        { id: null, role: 'GUEST' },
        input,
        { requestKey, accessToken },
      );
    },

    async getGuestHold(holdId, accessToken) {
      return execute(() => prisma.$transaction(async (transaction) => {
        await requireSchema(transaction);
        await lockHoldRow(transaction, holdId);
        const hold = await transaction.reservationHold.findUnique({ where: { id: holdId } });
        if (!hold || !guestTokenMatches(hold.guestAccessTokenHash, accessToken)) {
          throw new HttpError(404, 'Reservation hold not found');
        }
        if (hold.status === 'ACTIVE' && hold.expiresAt.getTime() <= Date.now()) {
          await expireHoldTransaction(transaction, hold, null);
        }
        return transaction.reservationHold.findUnique({
          where: { id: hold.id },
          select: {
            id: true,
            stationId: true,
            startAt: true,
            endAt: true,
            hourlyRateSnapshot: true,
            estimatedCost: true,
            advanceAmount: true,
            status: true,
            expiresAt: true,
            reservationId: true,
            payments: { select: paymentSelect, orderBy: { createdAt: 'asc' } },
          },
        });
      }));
    },

    async getHold(actor, holdId) {
      return execute(() => prisma.$transaction(async (transaction) => {
        await requireSchema(transaction);
        await lockHoldRow(transaction, holdId);
        const where = actor.role === 'CUSTOMER'
          ? { id: holdId, customerId: actor.id }
          : { id: holdId };
        const hold = await transaction.reservationHold.findFirst({ where });
        if (!hold) throw new HttpError(404, 'Reservation hold not found');
        if (hold.status === 'ACTIVE' && hold.expiresAt.getTime() <= Date.now()) {
          await expireHoldTransaction(transaction, hold, hold.createdById ?? null);
        }
        return transaction.reservationHold.findUnique({
          where: { id: hold.id },
          include: {
            payments: {
              select: {
                ...paymentSelect,
                refunds: true,
                actions: { orderBy: { createdAt: 'asc' } },
              },
            },
            actions: { orderBy: { createdAt: 'asc' } },
          },
        });
      }));
    },

    async submitHoldPayment(actor, holdId, input, guestAccessToken) {
      if (input.method === 'CASH') {
        throw new HttpError(400, 'CASH payments must be recorded manually by staff');
      }
      return execute(() => prisma.$transaction(async (transaction) => {
        await requireSchema(transaction);
        await lockHoldRow(transaction, holdId);
        const hold = await transaction.reservationHold.findUnique({ where: { id: holdId } });
        if (!hold) throw new HttpError(404, 'Reservation hold not found');
        const customerOwnsHold = actor.role === 'CUSTOMER' && hold.customerId === actor.id;
        const staffHandlesGuestHold = ['OWNER', 'EMPLOYEE'].includes(actor.role) && hold.customerId === null;
        const guestOwnsHold = actor.role === 'GUEST' &&
          hold.customerId === null &&
          guestTokenMatches(hold.guestAccessTokenHash, guestAccessToken);
        if (!customerOwnsHold && !staffHandlesGuestHold && !guestOwnsHold) {
          throw new HttpError(404, 'Reservation hold not found');
        }
        const now = new Date();
        if (hold.status === 'ACTIVE' && hold.expiresAt.getTime() <= now.getTime()) {
          await expireHoldTransaction(transaction, hold, actor.id ?? null);
        }
        const isLate = hold.status === 'EXPIRED' || hold.expiresAt.getTime() <= now.getTime();
        if (hold.status !== 'ACTIVE' && !isLate) {
          throw new HttpError(409, 'Reservation hold is no longer active');
        }
        if (!isLate) {
          const pendingPayment = await transaction.payment.findFirst({
            where: { holdId: hold.id, verificationStatus: 'PENDING' },
            select: { id: true },
          });
          if (pendingPayment) {
            throw new HttpError(409, 'A payment reference is already awaiting verification');
          }
        }
        const payment = await transaction.payment.create({
          data: {
            holdId: hold.id,
            recordedById: actor.id ?? null,
            amount: hold.advanceAmount,
            method: input.method,
            kind: 'ADVANCE',
            status: 'PENDING',
            verificationStatus: isLate ? 'LATE_MANUAL_HANDLING' : 'PENDING',
            reference: input.reference,
            paidAt: now,
          },
          select: paymentSelect,
        });
        await transaction.paymentAction.create({
          data: {
            paymentId: payment.id,
            holdId: hold.id,
            actorId: actor.id ?? null,
            action: isLate ? 'MANUAL_HANDLING' : 'SUBMITTED',
            details: isLate
              ? 'Late payment preserved; staff must refund or apply it with customer consent'
              : 'Reservation advance reference submitted',
          },
        });
        return payment;
      }));
    },

    async verifyHoldPayment(actor, holdId, paymentId, input) {
      requireStaff(actor);
      const result = await execute(() => prisma.$transaction(async (transaction) => {
        await requireSchema(transaction);
        const initialHold = await transaction.reservationHold.findUnique({
          where: { id: holdId },
          select: { stationId: true },
        });
        if (!initialHold) throw new HttpError(404, 'Reservation hold not found');
        await lockStationRow(transaction, initialHold.stationId);
        await lockHoldRow(transaction, holdId);
        const hold = await transaction.reservationHold.findUnique({ where: { id: holdId } });
        if (!hold) throw new HttpError(404, 'Reservation hold not found');
        await lockPaymentRow(transaction, paymentId);
        const payment = await transaction.payment.findFirst({
          where: { id: paymentId, holdId: hold.id },
        });
        if (!payment) throw new HttpError(404, 'Hold payment not found');
        if (payment.verificationStatus !== 'PENDING') {
          throw new HttpError(409, 'Payment has already been processed');
        }
        const now = new Date();
        if (hold.status === 'ACTIVE' && hold.expiresAt.getTime() <= now.getTime()) {
          await expireHoldTransaction(transaction, hold, actor.id);
          return { holdExpired: true };
        }
        if (hold.status === 'EXPIRED' || hold.expiresAt.getTime() <= now.getTime()) {
          return { holdExpired: true };
        }
        if (hold.status !== 'ACTIVE') throw new HttpError(409, 'Reservation hold is no longer active');
        if (await transaction.reservation.findFirst({
          where: overlapWhere(hold.stationId, hold.startAt, hold.endAt),
          select: { id: true },
        })) throw new HttpError(409, 'Reservation slot is no longer available');

        const nowVerified = new Date();
        const updated = await transaction.payment.updateMany({
          where: { id: payment.id, verificationStatus: 'PENDING' },
          data: {
            verificationStatus: input.approved ? 'VERIFIED' : 'REJECTED',
            verifiedById: actor.id,
            verifiedAt: nowVerified,
            verificationNote: input.note ?? null,
            status: input.approved ? 'PAID' : 'PENDING',
          },
        });
        if (updated.count !== 1) throw new HttpError(409, 'Payment has already been processed');
        if (!input.approved) {
          await transaction.paymentAction.create({
            data: {
              paymentId: payment.id,
              holdId: hold.id,
              actorId: actor.id,
              action: 'REJECTED',
              details: input.note ?? 'Payment reference rejected',
            },
          });
          return transaction.payment.findUnique({ where: { id: payment.id }, select: paymentSelect });
        }

        const reservation = await transaction.reservation.create({
          data: {
            stationId: hold.stationId,
            customerId: hold.customerId,
            createdById: hold.createdById,
            startAt: hold.startAt,
            endAt: hold.endAt,
            hourlyRateSnapshot: hold.hourlyRateSnapshot,
            estimatedCost: hold.estimatedCost,
            categoryNameSnapshot: hold.categoryNameSnapshot,
            status: 'CONFIRMED',
            guestName: hold.guestName,
            guestContact: hold.guestContact,
            guestContactNormalized: hold.guestContactNormalized,
          },
        });
        const attached = await transaction.payment.updateMany({
          where: { id: payment.id, verificationStatus: 'VERIFIED', reservationId: null },
          data: { reservationId: reservation.id },
        });
        if (attached.count !== 1) throw new HttpError(409, 'Payment was already allocated');
        await transaction.reservationHold.updateMany({
          where: { id: hold.id, status: 'ACTIVE', expiresAt: { gt: nowVerified }, reservationId: null },
          data: { status: 'CONFIRMED', reservationId: reservation.id, confirmedAt: nowVerified },
        }).then((result) => {
          if (result.count !== 1) throw new HttpError(409, 'Reservation hold expired during verification');
        });
        const verifiedPayment = await transaction.payment.findUnique({ where: { id: payment.id } });
        const allocationResult = await allocatePayment(
          transaction,
          verifiedPayment,
          { reservationId: reservation.id },
        );
        await transaction.paymentAction.create({
          data: {
            paymentId: payment.id,
            holdId: hold.id,
            reservationId: reservation.id,
            actorId: actor.id,
            action: 'VERIFIED',
            details: 'Advance verified and reservation confirmed',
          },
        });
        const savedPayment = await transaction.payment.findUnique({
          where: { id: payment.id },
          select: paymentSelect,
        });
        return { ...savedPayment, aggregatePaymentStatus: allocationResult.summary.status };
      }));
      if (result?.holdExpired) {
        throw new HttpError(409, 'Reservation hold has expired; payment requires manual handling');
      }
      return result;
    },

    async verifyPayment(actor, paymentId, input) {
      requireStaff(actor);
      return execute(() => prisma.$transaction(async (transaction) => {
        await requireSchema(transaction);
        const initial = await transaction.payment.findUnique({ where: { id: paymentId } });
        if (!initial) throw new HttpError(404, 'Payment not found');
        if (initial.holdId && !initial.reservationId && !initial.sessionId) {
          throw new HttpError(409, 'Verify hold payments through the hold verification endpoint');
        }
        const target = await lockTarget(transaction, initial);
        await lockPaymentRow(transaction, paymentId);
        const payment = await transaction.payment.findUnique({ where: { id: paymentId } });
        if (!payment) throw new HttpError(404, 'Payment not found');
        if (payment.verificationStatus !== 'PENDING') throw new HttpError(409, 'Payment has already been processed');
        const updated = await transaction.payment.updateMany({
          where: { id: payment.id, verificationStatus: 'PENDING' },
          data: {
            verificationStatus: input.approved ? 'VERIFIED' : 'REJECTED',
            verifiedById: actor.id,
            verifiedAt: new Date(),
            verificationNote: input.note ?? null,
            status: input.approved ? 'PAID' : 'PENDING',
          },
        });
        if (updated.count !== 1) throw new HttpError(409, 'Payment has already been processed');
        if (input.approved) {
          const verifiedPayment = await transaction.payment.findUnique({ where: { id: payment.id } });
          const allocationResult = await allocatePayment(transaction, verifiedPayment, target);
          const savedPayment = await transaction.payment.findUnique({
            where: { id: payment.id },
            select: paymentSelect,
          });
          await transaction.paymentAction.create({
            data: {
              paymentId: payment.id,
              reservationId: payment.reservationId,
              sessionId: payment.sessionId,
              actorId: actor.id,
              action: 'VERIFIED',
              details: input.note ?? null,
            },
          });
          return { ...savedPayment, aggregatePaymentStatus: allocationResult.summary.status };
        }
        await transaction.paymentAction.create({
          data: {
            paymentId: payment.id,
            reservationId: payment.reservationId,
            sessionId: payment.sessionId,
            actorId: actor.id,
            action: input.approved ? 'VERIFIED' : 'REJECTED',
            details: input.note ?? null,
          },
        });
        return transaction.payment.findUnique({ where: { id: payment.id }, select: paymentSelect });
      }));
    },

    async consentLatePayment(actor, paymentId, input) {
      if (actor.role !== 'CUSTOMER') throw new HttpError(403, 'Only the payment owner can consent');
      return execute(() => prisma.$transaction(async (transaction) => {
        await requireSchema(transaction);
        const initial = await transaction.payment.findUnique({
          where: { id: paymentId },
          select: { holdId: true },
        });
        if (!initial?.holdId) throw new HttpError(404, 'Late hold payment not found');
        await lockHoldRow(transaction, initial.holdId);
        await lockPaymentRow(transaction, paymentId);
        const payment = await transaction.payment.findUnique({
          where: { id: paymentId },
          include: { hold: { select: { customerId: true } } },
        });
        if (
          !payment ||
          payment.verificationStatus !== 'LATE_MANUAL_HANDLING' ||
          payment.hold?.customerId !== actor.id
        ) {
          throw new HttpError(404, 'Late hold payment not found');
        }
        const reservation = await transaction.reservation.findFirst({
          where: { id: input.reservationId, customerId: actor.id, status: 'CONFIRMED' },
          select: { id: true },
        });
        if (!reservation) throw new HttpError(404, 'Confirmed customer reservation not found');
        const previous = await transaction.paymentAction.findFirst({
          where: {
            paymentId: payment.id,
            reservationId: reservation.id,
            actorId: actor.id,
            action: 'TRANSFER_CONSENTED',
          },
        });
        if (previous) return previous;
        return transaction.paymentAction.create({
          data: {
            paymentId: payment.id,
            holdId: payment.holdId,
            reservationId: reservation.id,
            actorId: actor.id,
            action: 'TRANSFER_CONSENTED',
            details: 'Customer consented to apply this late payment to the specified reservation',
          },
        });
      }));
    },

    async applyLatePayment(actor, paymentId, input) {
      requireStaff(actor);
      return execute(() => prisma.$transaction(async (transaction) => {
        await requireSchema(transaction);
        const initial = await transaction.payment.findUnique({ where: { id: paymentId } });
        if (!initial) throw new HttpError(404, 'Payment not found');
        await lockTarget(transaction, { reservationId: input.reservationId });
        await lockPaymentRow(transaction, paymentId);
        const payment = await transaction.payment.findUnique({ where: { id: paymentId } });
        if (payment.verificationStatus !== 'LATE_MANUAL_HANDLING') {
          throw new HttpError(409, 'Only late payments may be applied to a new reservation');
        }
        const reservation = await transaction.reservation.findUnique({ where: { id: input.reservationId } });
        if (!reservation || reservation.status !== 'CONFIRMED') {
          throw new HttpError(409, 'Payment can only be applied to a confirmed reservation');
        }
        const customerId = payment.holdId
          ? (await transaction.reservationHold.findUnique({
              where: { id: payment.holdId },
              select: { customerId: true },
            }))?.customerId
          : null;
        if (!customerId) throw new HttpError(409, 'Guest late payments cannot be transferred');
        const consent = await transaction.paymentAction.findFirst({
          where: {
            paymentId: payment.id,
            reservationId: reservation.id,
            actorId: customerId,
            action: 'TRANSFER_CONSENTED',
          },
          select: { id: true },
        });
        if (!consent) throw new HttpError(409, 'Customer consent is required before applying a late payment');
        const updated = await transaction.payment.updateMany({
          where: { id: payment.id, verificationStatus: 'LATE_MANUAL_HANDLING', reservationId: null },
          data: {
            reservationId: reservation.id,
            verificationStatus: 'VERIFIED',
            verifiedById: actor.id,
            verifiedAt: new Date(),
            verificationNote: 'Applied to a new reservation with customer consent',
            status: 'PAID',
          },
        });
        if (updated.count !== 1) throw new HttpError(409, 'Late payment was already handled');
        const appliedPayment = await transaction.payment.findUnique({ where: { id: payment.id } });
        const allocationResult = await allocatePayment(
          transaction,
          appliedPayment,
          { reservationId: reservation.id },
        );
        await transaction.paymentAction.create({
          data: {
            paymentId: payment.id,
            holdId: payment.holdId,
            reservationId: reservation.id,
            actorId: actor.id,
            action: 'TRANSFERRED',
            details: 'Late payment applied to a new reservation with customer consent',
          },
        });
        const savedPayment = await transaction.payment.findUnique({
          where: { id: payment.id },
          select: paymentSelect,
        });
        return { ...savedPayment, aggregatePaymentStatus: allocationResult.summary.status };
      }));
    },

    async recordManualPayment(actor, input) {
      requireStaff(actor);
      return execute(() => prisma.$transaction(async (transaction) => {
        await requireSchema(transaction);
        if (input.requestKey) {
          const previous = await transaction.payment.findUnique({
            where: { requestKey: input.requestKey },
          });
          if (previous) {
            const sameTarget = input.sessionId
              ? previous.sessionId === input.sessionId
              : previous.reservationId === input.reservationId;
            if (!sameTarget || previous.method !== input.method ||
                !asDecimal(previous.amount).equals(input.amount) ||
                previous.reference !== (input.reference ?? null)) {
              throw new HttpError(409, 'Payment request key was already used for a different payment');
            }
            return previous;
          }
        }
        const target = await lockTarget(transaction, input);
        const targetInfo = await loadTarget(transaction, target);
        if (targetInfo.session) {
          if (!['ACTIVE', 'COMPLETED'].includes(targetInfo.session.status)) {
            throw new HttpError(409, 'Payment is not available for this gaming session');
          }
        } else if (targetInfo.reservation?.status !== 'CONFIRMED') {
          throw new HttpError(409, 'Manual reservation payments require a confirmed reservation');
        }
        const summary = await getSummary(transaction, targetInfo);
        const amount = asDecimal(input.amount);
        if (amount.greaterThan(summary.outstanding)) {
          throw new HttpError(409, 'Payment amount exceeds the outstanding balance');
        }
        const now = new Date();
        const allocationTarget = input.sessionId
          ? { sessionId: targetInfo.sessionId }
          : { reservationId: targetInfo.reservationId };
        const payment = await transaction.payment.create({
          data: {
            reservationId: allocationTarget.reservationId ?? null,
            sessionId: allocationTarget.sessionId ?? null,
            recordedById: actor.id,
            verifiedById: actor.id,
            amount,
            method: input.method,
            kind: targetInfo.reservationId || targetInfo.session?.reservationId
              ? 'FINAL'
              : 'WALK_IN',
            status: 'PAID',
            verificationStatus: 'VERIFIED',
            paidAt: now,
            verifiedAt: now,
            reference: input.reference ?? null,
            requestKey: input.requestKey ?? null,
          },
        });
        const allocationResult = await allocatePayment(transaction, payment, allocationTarget);
        await transaction.paymentAction.create({
          data: {
            paymentId: payment.id,
            reservationId: targetInfo.reservationId,
            sessionId: targetInfo.sessionId,
            actorId: actor.id,
            action: 'VERIFIED',
            details: 'Manual staff payment recorded and allocated',
          },
        });
        const savedPayment = await transaction.payment.findUnique({
          where: { id: payment.id },
          select: paymentSelect,
        });
        return { ...savedPayment, aggregatePaymentStatus: allocationResult.summary.status };
      }));
    },

    async processRefund(actor, paymentId, input) {
      requireStaff(actor);
      return execute(() => prisma.$transaction(async (transaction) => {
        await requireSchema(transaction);
        const initial = await transaction.payment.findUnique({
          where: { id: paymentId },
          select: { reservationId: true, sessionId: true, holdId: true },
        });
        if (!initial) throw new HttpError(404, 'Payment not found');
        if (initial.reservationId || initial.sessionId) {
          await lockTarget(transaction, initial);
        } else if (initial.holdId) {
          await lockHoldRow(transaction, initial.holdId);
        }
        await lockPaymentRow(transaction, paymentId);
        const payment = await transaction.payment.findUnique({
          where: { id: paymentId },
          include: { refunds: true, allocations: true },
        });
        if (!payment) throw new HttpError(404, 'Payment not found');
        if (input.requestKey) {
          const previous = await transaction.paymentRefund.findUnique({
            where: { requestKey: input.requestKey },
          });
          if (previous) {
            if (previous.paymentId !== payment.id || !asDecimal(previous.amount).equals(input.amount)) {
              throw new HttpError(409, 'Refund request key was already used for a different request');
            }
            return previous;
          }
        }
        if (!['VERIFIED', 'LATE_MANUAL_HANDLING'].includes(payment.verificationStatus)) {
          throw new HttpError(409, 'Only verified or late-manual payments can be refunded');
        }
        const forfeiture = await transaction.paymentAction.findFirst({
          where: { paymentId: payment.id, action: 'FORFEITED' },
          select: { id: true },
        });
        if (forfeiture) throw new HttpError(409, 'Forfeited advances cannot be refunded');
        const allocated = payment.allocations.reduce(
          (sum, allocation) => sum.add(asDecimal(allocation.amount)),
          new Prisma.Decimal(0),
        );
        const refunded = payment.refunds
          .filter((refund) => refund.status === 'PROCESSED')
          .reduce((sum, refund) => sum.add(asDecimal(refund.amount)), new Prisma.Decimal(0));
        const refundable = (payment.verificationStatus === 'LATE_MANUAL_HANDLING'
          ? asDecimal(payment.amount)
          : allocated).sub(refunded);
        const amount = asDecimal(input.amount);
        if (!amount.greaterThan(0) || amount.greaterThan(refundable)) {
          throw new HttpError(409, 'Refund amount exceeds the refundable balance');
        }
        const refund = await transaction.paymentRefund.create({
          data: {
            paymentId: payment.id,
            approvedById: actor.id,
            requestKey: input.requestKey ?? null,
            amount,
            method: input.method,
            reference: input.reference ?? null,
            reason: input.reason,
            status: 'PROCESSED',
            processedAt: new Date(),
          },
        });
        const nowRefunded = refunded.add(amount);
        await transaction.payment.updateMany({
          where: { id: payment.id, verificationStatus: payment.verificationStatus },
          data: {
            status: nowRefunded.greaterThanOrEqualTo(payment.amount) ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
          },
        });
        const targetStatus = payment.reservationId || payment.sessionId
          ? await refreshTargetStatus(transaction, payment)
          : null;
        await transaction.paymentAction.create({
          data: {
            paymentId: payment.id,
            refundId: refund.id,
            reservationId: payment.reservationId,
            sessionId: payment.sessionId,
            actorId: actor.id,
            action: 'REFUND_PROCESSED',
            details: input.reason,
          },
        });
        return {
          ...refund,
          ...(targetStatus ? { aggregatePaymentStatus: targetStatus.summary.status } : {}),
        };
      }));
    },

    async listPayments(actor, filters = {}) {
      const where = actor.role === 'CUSTOMER'
        ? {
            OR: [
              { reservation: { customerId: actor.id } },
              { session: { customerId: actor.id } },
              { hold: { customerId: actor.id } },
            ],
          }
        : {};
      return prisma.payment.findMany({
        where,
        select: paymentSelect,
        ...(filters.limit ? { take: filters.limit } : {}),
        orderBy: { createdAt: 'desc' },
      });
    },

    async getPayment(actor, paymentId) {
      const where = actor.role === 'CUSTOMER'
        ? {
            id: paymentId,
            OR: [
              { reservation: { customerId: actor.id } },
              { session: { customerId: actor.id } },
              { hold: { customerId: actor.id } },
            ],
          }
        : { id: paymentId };
      const payment = await prisma.payment.findFirst({ where, select: paymentSelect });
      if (!payment) throw new HttpError(404, 'Payment not found');
      const [refunds, actions] = await Promise.all([
        prisma.paymentRefund.findMany({
          where: { paymentId: payment.id },
          orderBy: { createdAt: 'asc' },
        }),
        prisma.paymentAction.findMany({
          where: { paymentId: payment.id },
          orderBy: { createdAt: 'asc' },
        }),
      ]);
      return { ...payment, refunds, actions };
    },

    async reservationHistory(actor, reservationId) {
      const reservation = await prisma.reservation.findFirst({
        where: actor.role === 'CUSTOMER'
          ? { id: reservationId, customerId: actor.id }
          : { id: reservationId },
        select: { id: true, session: { select: { id: true } }, hold: { select: { id: true } } },
      });
      if (!reservation) throw new HttpError(404, 'Reservation not found');
      const targetWhere = {
        OR: [
          { reservationId: reservation.id },
          ...(reservation.session ? [{ sessionId: reservation.session.id }] : []),
        ],
      };
      const [payments, allocations, refunds, actions] = await Promise.all([
        prisma.payment.findMany({ where: targetWhere, select: paymentSelect }),
        prisma.paymentAllocation.findMany({ where: targetWhere }),
        prisma.paymentRefund.findMany({ where: { payment: targetWhere } }),
        prisma.paymentAction.findMany({
          where: {
            OR: [
              { reservationId: reservation.id },
              ...(reservation.session ? [{ sessionId: reservation.session.id }] : []),
              ...(reservation.hold ? [{ holdId: reservation.hold.id }] : []),
            ],
          },
          orderBy: { createdAt: 'asc' },
        }),
      ]);
      return { payments, allocations, refunds, actions };
    },

    async sessionHistory(actor, sessionId) {
      const session = await prisma.gamingSession.findFirst({
        where: actor.role === 'CUSTOMER'
          ? { id: sessionId, customerId: actor.id }
          : { id: sessionId },
        select: {
          id: true,
          reservationId: true,
          reservation: { select: { hold: { select: { id: true } } } },
        },
      });
      if (!session) throw new HttpError(404, 'Gaming session not found');
      const targetWhere = {
        OR: [
          { sessionId: session.id },
          ...(session.reservationId ? [{ reservationId: session.reservationId }] : []),
        ],
      };
      const [payments, allocations, refunds, actions] = await Promise.all([
        prisma.payment.findMany({ where: targetWhere, select: paymentSelect }),
        prisma.paymentAllocation.findMany({ where: targetWhere }),
        prisma.paymentRefund.findMany({ where: { payment: targetWhere } }),
        prisma.paymentAction.findMany({
          where: {
            OR: [
              { sessionId: session.id },
              ...(session.reservationId ? [{ reservationId: session.reservationId }] : []),
              ...(session.reservation?.hold ? [{ holdId: session.reservation.hold.id }] : []),
            ],
          },
          orderBy: { createdAt: 'asc' },
        }),
      ]);
      return { payments, allocations, refunds, actions };
    },

    async outstanding(actor, target) {
      if (actor.role === 'CUSTOMER') {
        const where = target.reservationId
          ? { id: target.reservationId, customerId: actor.id }
          : { id: target.sessionId, customerId: actor.id };
        const own = target.reservationId
          ? await prisma.reservation.findFirst({ where, select: { id: true } })
          : await prisma.gamingSession.findFirst({ where, select: { id: true } });
        if (!own) throw new HttpError(404, 'Billable record not found');
      }
      return prisma.$transaction(async (transaction) => {
        await requireSchema(transaction);
        const targetInfo = await loadTarget(transaction, target);
        const summary = await getSummary(transaction, targetInfo);
        const netPaid = summary.allocated.sub(summary.refunded);
        const session = targetInfo.session;
        const billing = session
          ? {
              policy: session.billableBlocks === null ? 'HISTORICAL' : '30_MINUTE_BLOCKS',
              appliedHourlyRate: session.appliedHourlyRate,
              startAt: session.startAt,
              actualEndAt: session.endAt,
              estimatedEndAt: session.estimatedEndAt,
              actualBlocks: session.actualBillableBlocks,
              estimatedBlocks: session.estimatedBillableBlocks,
              billableBlocks: session.billableBlocks,
              chargeBasis: session.estimatedBillableBlocks !== null &&
                session.estimatedBillableBlocks > session.actualBillableBlocks
                ? 'ESTIMATED'
                : 'ACTUAL',
              calculatedCharge: session.calculatedCharge,
              finalAmount: session.totalCharge,
            }
          : null;
        return {
          reservationId: targetInfo.reservationId,
          sessionId: targetInfo.sessionId,
          totalRequired: targetInfo.total.toFixed(2),
          amountPaid: netPaid.greaterThan(0) ? netPaid.toFixed(2) : '0.00',
          refunded: summary.refunded.toFixed(2),
          outstanding: ['CANCELLED', 'NO_SHOW'].includes(targetInfo.reservation?.status)
            ? '0.00'
            : summary.outstanding.toFixed(2),
          paymentStatus: summary.status,
          billing,
        };
      });
    },

    async lookupCustomerPayments(actor, identity) {
      requireStaff(actor);
      await requireSchema(prisma);
      const guestWhere = identity.type === 'guest'
        ? {
            guestName: { equals: identity.guestName, mode: 'insensitive' },
            ...(identity.guestContactNormalized
              ? { guestContactNormalized: identity.guestContactNormalized }
              : {}),
            customerId: null,
          }
        : null;
      const [reservations, sessions, holds] = await Promise.all([
        prisma.reservation.findMany({
          where: identity.type === 'registered'
            ? {
                customerId: identity.customerId,
                status: 'CONFIRMED',
              }
            : {
                ...guestWhere,
                id: { in: identity.reservationIds },
                status: 'CONFIRMED',
              },
          select: {
            id: true,
            customerId: true,
            guestName: true,
            guestContact: true,
            stationId: true,
            startAt: true,
            endAt: true,
            estimatedCost: true,
            categoryNameSnapshot: true,
            status: true,
            session: { select: { id: true, status: true } },
            station: {
              select: {
                stationNumber: true,
                category: { select: { name: true } },
              },
            },
            hold: { select: { id: true } },
          },
          orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
          take: 50,
        }),
        prisma.gamingSession.findMany({
          where: identity.type === 'registered'
            ? {
                customerId: identity.customerId,
                status: { in: ['ACTIVE', 'COMPLETED'] },
              }
            : {
                ...guestWhere,
                id: { in: identity.sessionIds },
                status: { in: ['ACTIVE', 'COMPLETED'] },
              },
          select: {
            id: true,
            customerId: true,
            guestName: true,
            guestContact: true,
            reservationId: true,
            stationId: true,
            startAt: true,
            endAt: true,
            totalCharge: true,
            status: true,
            categoryNameSnapshot: true,
            reservation: {
              select: {
                id: true,
                hold: { select: { id: true } },
              },
            },
            station: {
              select: {
                stationNumber: true,
                category: { select: { name: true } },
              },
            },
          },
          orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
          take: 50,
        }),
        prisma.reservationHold.findMany({
          where: identity.type === 'registered'
            ? {
                customerId: identity.customerId,
                status: { in: ['ACTIVE', 'EXPIRED'] },
              }
            : {
                ...guestWhere,
                id: { in: identity.holdIds },
                status: { in: ['ACTIVE', 'EXPIRED'] },
              },
          select: {
            id: true,
            guestName: true,
            guestContact: true,
            stationId: true,
            startAt: true,
            endAt: true,
            advanceAmount: true,
            estimatedCost: true,
            categoryNameSnapshot: true,
            status: true,
            expiresAt: true,
            reservationId: true,
            payments: {
              select: {
                id: true,
                amount: true,
                method: true,
                reference: true,
                verificationStatus: true,
              },
            },
            station: {
              select: {
                stationNumber: true,
                category: { select: { name: true } },
              },
            },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 50,
        }),
      ]);

      const records = [];
      const customer = identity.type === 'registered'
        ? await prisma.user.findFirst({
            where: { id: identity.customerId, role: 'CUSTOMER' },
            select: { name: true },
          })
        : null;
      const sessionReservationIds = new Set(
        sessions.map((session) => session.reservationId).filter(Boolean),
      );
      for (const reservation of reservations) {
        if (reservation.session || sessionReservationIds.has(reservation.id)) continue;
        const balance = await this.outstanding(actor, { reservationId: reservation.id });
        const pendingPayments = await transactionPayments(prisma, [
          { reservationId: reservation.id },
          ...(reservation.hold ? [{ holdId: reservation.hold.id }] : []),
        ]);
        if (balance.outstanding === '0.00' && pendingPayments.length === 0) continue;
        records.push({
          type: 'reservation',
          targetId: reservation.id,
          customerName: reservation.guestName ?? customer?.name ?? null,
          station: reservation.station?.stationNumber ?? '',
          category: reservation.categoryNameSnapshot ??
            reservation.station?.category?.name ?? '',
          startAt: reservation.startAt,
          endAt: reservation.endAt,
          totalAmount: balance.totalRequired,
          alreadyPaid: balance.amountPaid,
          outstanding: balance.outstanding,
          paymentStatus: balance.paymentStatus,
          pendingVerification: pendingPayments.length > 0,
          pendingPayments,
          reservationStatus: reservation.status,
        });
      }
      for (const session of sessions) {
        const balance = await this.outstanding(actor, { sessionId: session.id });
        const pendingPayments = await transactionPayments(prisma, [
          { sessionId: session.id },
          ...(session.reservationId ? [{ reservationId: session.reservationId }] : []),
          ...(session.reservation?.hold ? [{ holdId: session.reservation.hold.id }] : []),
        ]);
        if (balance.outstanding === '0.00' && pendingPayments.length === 0) continue;
        records.push({
          type: 'session',
          targetId: session.id,
          customerName: session.guestName ?? customer?.name ?? null,
          station: session.station?.stationNumber ?? '',
          category: session.categoryNameSnapshot ??
            session.station?.category?.name ?? '',
          startAt: session.startAt,
          endAt: session.endAt,
          totalAmount: balance.totalRequired,
          alreadyPaid: balance.amountPaid,
          outstanding: balance.outstanding,
          paymentStatus: balance.paymentStatus,
          pendingVerification: pendingPayments.length > 0,
          pendingPayments,
          sessionStatus: session.status,
        });
      }
      for (const hold of holds) {
        const pendingPayments = hold.payments.filter((payment) => (
          ['PENDING', 'LATE_MANUAL_HANDLING'].includes(payment.verificationStatus)
        ));
        if (pendingPayments.length === 0) continue;
        records.push({
          type: 'hold',
          targetId: hold.id,
          customerName: hold.guestName ?? null,
          station: hold.station?.stationNumber ?? '',
          category: hold.categoryNameSnapshot ?? hold.station?.category?.name ?? '',
          startAt: hold.startAt,
          endAt: hold.endAt,
          totalAmount: hold.estimatedCost.toFixed(2),
          alreadyPaid: '0.00',
          outstanding: hold.advanceAmount.toFixed(2),
          paymentStatus: hold.status,
          pendingVerification: true,
          pendingPayments,
          reservationStatus: hold.status,
          expiresAt: hold.expiresAt,
        });
      }
      return records.sort((left, right) => (
        new Date(right.startAt).getTime() - new Date(left.startAt).getTime()
      ));
    },

    async getSessionBalanceSummaries(actor, sessions) {
      requireStaff(actor);
      if (sessions.length === 0) return {};

      const sessionIds = sessions.map(({ id }) => id);
      const reservationIds = sessions
        .map((session) => session.reservation?.id)
        .filter(Boolean);
      const allocationTargets = [
        { sessionId: { in: sessionIds } },
        ...(reservationIds.length ? [{ reservationId: { in: reservationIds } }] : []),
      ];
      const payments = await prisma.$transaction(async (transaction) => {
        await requireSchema(transaction);
        return transaction.payment.findMany({
          where: {
            verificationStatus: 'VERIFIED',
            allocations: { some: { OR: allocationTargets } },
          },
          select: {
            id: true,
            allocations: {
              orderBy: { id: 'asc' },
              select: {
                id: true,
                sessionId: true,
                reservationId: true,
                amount: true,
              },
            },
            refunds: {
              where: { status: 'PROCESSED' },
              select: { amount: true, status: true },
            },
          },
        });
      });

      const summaries = {};
      for (const session of sessions) {
        if (session.totalCharge === null || session.totalCharge === undefined) {
          throw new HttpError(409, 'The target has no calculated payable amount');
        }
        const allocationIds = new Set();
        const allocations = [];
        const refunds = [];
        for (const payment of payments) {
          const targetAllocations = payment.allocations.filter((allocation) => (
            allocation.sessionId === session.id ||
            (session.reservation?.id && allocation.reservationId === session.reservation.id)
          ));
          if (targetAllocations.length === 0) continue;

          const targetIds = new Set(targetAllocations.map(({ id }) => id));
          for (const allocation of targetAllocations) {
            if (allocationIds.has(allocation.id)) continue;
            allocationIds.add(allocation.id);
            allocations.push({
              amount: allocation.amount,
              payment: { verificationStatus: 'VERIFIED' },
            });
          }
          for (const refund of payment.refunds) {
            const targetCents = targetRefundCents(refund, payment.allocations, targetIds);
            if (targetCents > 0n) {
              refunds.push({ amount: centsToAmount(targetCents), status: refund.status });
            }
          }
        }

        const summary = calculatePaymentSummary(session.totalCharge, allocations, refunds);
        const netPaid = summary.allocated.sub(summary.refunded);
        const reservationStatus = session.reservation?.status;
        const billing = {
          policy: session.billableBlocks === null ? 'HISTORICAL' : '30_MINUTE_BLOCKS',
          appliedHourlyRate: session.appliedHourlyRate,
          startAt: session.startAt,
          actualEndAt: session.endAt,
          estimatedEndAt: session.estimatedEndAt,
          actualBlocks: session.actualBillableBlocks,
          estimatedBlocks: session.estimatedBillableBlocks,
          billableBlocks: session.billableBlocks,
          chargeBasis: session.estimatedBillableBlocks !== null &&
            session.estimatedBillableBlocks > session.actualBillableBlocks
            ? 'ESTIMATED'
            : 'ACTUAL',
          calculatedCharge: session.calculatedCharge,
          finalAmount: session.totalCharge,
        };
        summaries[session.id] = {
          reservationId: session.reservation?.id ?? null,
          sessionId: session.id,
          totalRequired: asDecimal(session.totalCharge).toFixed(2),
          amountPaid: netPaid.greaterThan(0) ? netPaid.toFixed(2) : '0.00',
          refunded: summary.refunded.toFixed(2),
          outstanding: ['CANCELLED', 'NO_SHOW'].includes(reservationStatus)
            ? '0.00'
            : summary.outstanding.toFixed(2),
          paymentStatus: summary.status,
          billing,
        };
      }
      return summaries;
    },

    async refundHistory(actor) {
      if (!['OWNER', 'EMPLOYEE'].includes(actor.role)) throw new HttpError(403, 'You are not authorized');
      return prisma.paymentRefund.findMany({
        include: { payment: true },
        orderBy: { createdAt: 'desc' },
      });
    },

    async pendingVerifications(actor) {
      requireStaff(actor);
      return prisma.payment.findMany({
        where: pendingVerificationWhere,
        select: paymentSelect,
        orderBy: { createdAt: 'asc' },
      });
    },
    async pendingVerificationCount(actor) {
      requireStaff(actor);
      return prisma.payment.count({
        where: pendingVerificationWhere,
      });
    },
  };
}
