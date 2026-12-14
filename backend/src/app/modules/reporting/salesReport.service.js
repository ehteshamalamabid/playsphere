import { Prisma } from '@prisma/client';
import { HttpError } from '../../utils/httpError.js';
import { isPhase7SchemaReady } from '../../lib/paymentLock.js';

const timezone = 'Asia/Dhaka';
const validPeriods = ['daily', 'weekly', 'monthly'];
const validCategoryRanges = ['7', '30', '90', 'all'];
const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: timezone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const hourFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: timezone,
  hour: '2-digit',
  hourCycle: 'h23',
});
const weekdayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: timezone,
  weekday: 'short',
});

function parts(formatter, date) {
  return Object.fromEntries(
    formatter.formatToParts(date)
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, value]),
  );
}

function dateKey(date) {
  const { year, month, day } = parts(dayFormatter, date);
  return `${year}-${month}-${day}`;
}

function dhakaMidnight(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day) - 6 * 60 * 60 * 1000);
}

function amountToCents(value) {
  const amount = value?.toString?.() ?? String(value);
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(amount);
  if (!match) throw new RangeError('A payment report amount is not a valid BDT decimal');
  const fraction = (match[2] || '').padEnd(2, '0');
  const cents = Number(match[1]) * 100 + Number(fraction || 0);
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError('A payment report amount exceeds safe aggregation precision');
  }
  return cents;
}

function formatCents(cents) {
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

export function getSalesRange(period, now = new Date()) {
  if (!validPeriods.includes(period)) {
    throw new HttpError(400, 'period must be daily, weekly, or monthly');
  }
  const local = parts(dayFormatter, now);
  const year = Number(local.year);
  const month = Number(local.month);
  const day = Number(local.day);
  let startAt;
  let count;
  let stepMs;

  if (period === 'daily') {
    startAt = dhakaMidnight(year, month, day);
    count = 24;
    stepMs = 60 * 60 * 1000;
  } else if (period === 'weekly') {
    startAt = dhakaMidnight(year, month, day - 6);
    count = 7;
    stepMs = 24 * 60 * 60 * 1000;
  } else {
    startAt = dhakaMidnight(year, month, 1);
    count = new Date(Date.UTC(year, month, 0)).getUTCDate();
    stepMs = 24 * 60 * 60 * 1000;
  }

  const endAt = new Date(startAt.getTime() + count * stepMs);
  const buckets = Array.from({ length: count }, (_, index) => {
    const bucketStart = new Date(startAt.getTime() + index * stepMs);
    const label = period === 'daily'
      ? `${parts(hourFormatter, bucketStart).hour}:00`
      : period === 'weekly'
        ? `${weekdayFormatter.format(bucketStart)} ${Number(parts(dayFormatter, bucketStart).day)}`
        : String(Number(parts(dayFormatter, bucketStart).day));
    return {
      key: period === 'daily'
        ? `${dateKey(bucketStart)}T${parts(hourFormatter, bucketStart).hour}`
        : dateKey(bucketStart),
      label,
      grossCents: 0,
      refundCents: 0,
    };
  });

  return { period, startAt, endAt, stepMs, buckets };
}

export function getCategoryRevenueRange(range, now = new Date()) {
  if (!validCategoryRanges.includes(range)) {
    throw new HttpError(400, 'range must be 7, 30, 90, or all');
  }
  const local = parts(dayFormatter, now);
  const year = Number(local.year);
  const month = Number(local.month);
  const day = Number(local.day);
  const startAt = range === 'all'
    ? new Date(0)
    : dhakaMidnight(year, month, day - Number(range) + 1);
  const endAt = dhakaMidnight(year, month, day + 1);
  return { range, startAt, endAt, timezone };
}

function categoryName(allocation) {
  return allocation.session?.categoryNameSnapshot ||
    allocation.reservation?.session?.categoryNameSnapshot ||
    allocation.reservation?.categoryNameSnapshot ||
    allocation.session?.station?.category?.name ||
    allocation.reservation?.station?.category?.name ||
    'Unattributed category';
}

function allocationCategory(allocation) {
  return categoryName(allocation);
}

export function buildCategoryRevenueReport(range, now, grossAllocations, refunds, refundAllocations) {
  const period = getCategoryRevenueRange(range, now);
  const categories = new Map();
  const getCategory = (name) => {
    if (!categories.has(name)) categories.set(name, { grossCents: 0, refundCents: 0 });
    return categories.get(name);
  };
  let grossTotal = 0;
  for (const allocation of grossAllocations) {
    if (allocation.payment?.verificationStatus !== 'VERIFIED' || !allocation.payment.verifiedAt) continue;
    const verifiedAt = new Date(allocation.payment.verifiedAt);
    if (!Number.isFinite(verifiedAt.getTime()) || verifiedAt < period.startAt || verifiedAt >= period.endAt) continue;
    const amount = amountToCents(allocation.amount);
    getCategory(allocationCategory(allocation)).grossCents += amount;
    grossTotal += amount;
  }

  const allocationsByPayment = new Map();
  for (const allocation of refundAllocations) {
    const list = allocationsByPayment.get(allocation.paymentId) || [];
    list.push({ allocation, amountCents: amountToCents(allocation.amount) });
    allocationsByPayment.set(allocation.paymentId, list);
  }
  let refundTotal = 0;
  for (const refund of refunds) {
    if (refund.status !== 'PROCESSED' ||
      refund.payment?.verificationStatus !== 'VERIFIED' ||
      !refund.processedAt) continue;
    const processedAt = new Date(refund.processedAt);
    if (!Number.isFinite(processedAt.getTime()) ||
      processedAt < period.startAt || processedAt >= period.endAt) continue;
    const targets = allocationsByPayment.get(refund.paymentId) || [];
    const allocatedCents = targets.reduce((sum, item) => sum + item.amountCents, 0);
    const refundCents = amountToCents(refund.amount);
    if (targets.length === 0 || allocatedCents === 0) continue;
    if (refundCents > allocatedCents) {
      throw new RangeError('A processed refund exceeds its verified payment allocations');
    }

    let remainingCents = refundCents;
    const shares = targets.map((item) => {
      const share = Number(
        (BigInt(refundCents) * BigInt(item.amountCents)) / BigInt(allocatedCents),
      );
      remainingCents -= share;
      return share;
    });
    for (let index = 0; remainingCents > 0; index = (index + 1) % shares.length) {
      shares[index] += 1;
      remainingCents -= 1;
    }
    targets.forEach(({ allocation }, index) => {
      getCategory(allocationCategory(allocation)).refundCents += shares[index];
    });
    refundTotal += refundCents;
  }

  const entries = [...categories.entries()]
    .map(([name, values]) => ({
      name,
      gross: formatCents(values.grossCents),
      refunds: formatCents(values.refundCents),
      net: formatCents(values.grossCents - values.refundCents),
      netCents: values.grossCents - values.refundCents,
    }))
    .sort((left, right) => right.netCents - left.netCents || left.name.localeCompare(right.name));
  const netTotal = grossTotal - refundTotal;
  const positiveNet = entries.reduce((sum, entry) => sum + Math.max(0, entry.netCents), 0);
  return {
    range: period.range,
    timezone: period.timezone,
    startAt: period.startAt.toISOString(),
    endAt: period.endAt.toISOString(),
    totals: {
      gross: formatCents(grossTotal),
      refunds: formatCents(refundTotal),
      net: formatCents(netTotal),
    },
    categories: entries.map(({ netCents, ...entry }) => ({
      ...entry,
      percentage: positiveNet > 0 && netCents > 0
        ? Number(((netCents / positiveNet) * 100).toFixed(1))
        : 0,
    })),
  };
}

export function buildSalesReport(period, now, allocations, refunds) {
  const range = getSalesRange(period, now);
  const { startAt, endAt, stepMs, buckets } = range;
  const grossTotal = { cents: 0 };
  const refundTotal = { cents: 0 };

  for (const allocation of allocations) {
    const payment = allocation.payment;
    if (payment?.verificationStatus !== 'VERIFIED' || !payment.verifiedAt) continue;
    const verifiedAt = new Date(payment.verifiedAt);
    if (!Number.isFinite(verifiedAt.getTime())) continue;
    if (verifiedAt < startAt || verifiedAt >= endAt) continue;
    const index = Math.floor((verifiedAt.getTime() - startAt.getTime()) / stepMs);
    const amount = amountToCents(allocation.amount);
    buckets[index].grossCents += amount;
    grossTotal.cents += amount;
  }

  for (const refund of refunds) {
    if (refund.status !== 'PROCESSED' ||
      refund.payment?.verificationStatus !== 'VERIFIED' ||
      !refund.processedAt) continue;
    const processedAt = new Date(refund.processedAt);
    if (!Number.isFinite(processedAt.getTime())) continue;
    if (processedAt < startAt || processedAt >= endAt) continue;
    const index = Math.floor((processedAt.getTime() - startAt.getTime()) / stepMs);
    const amount = amountToCents(refund.amount);
    buckets[index].refundCents += amount;
    refundTotal.cents += amount;
  }

  const data = buckets.map(({ key, label, grossCents, refundCents }) => ({
    key,
    label,
    gross: formatCents(grossCents),
    refunds: formatCents(refundCents),
    net: formatCents(grossCents - refundCents),
  }));
  const netCents = grossTotal.cents - refundTotal.cents;

  return {
    period,
    timezone,
    startAt: startAt.toISOString(),
    endAt: endAt.toISOString(),
    totals: {
      gross: formatCents(grossTotal.cents),
      refunds: formatCents(refundTotal.cents),
      net: formatCents(netCents),
    },
    buckets: data,
  };
}

function salesBucketEvents(rows, range, type) {
  return rows.map(({ bucket_index: index, amount }) => {
    if (!Number.isInteger(index) || index < 0 || index >= range.buckets.length) {
      throw new RangeError('A sales report query returned an invalid bucket');
    }
    const eventAt = new Date(range.startAt.getTime() + index * range.stepMs);
    return type === 'allocation'
      ? {
          amount,
          payment: { verificationStatus: 'VERIFIED', verifiedAt: eventAt },
        }
      : {
          amount,
          status: 'PROCESSED',
          processedAt: eventAt,
          payment: { verificationStatus: 'VERIFIED' },
        };
  });
}

function money(value) {
  return new Prisma.Decimal(value?.toString?.() ?? value ?? 0).toFixed(2);
}

function sumGroupAmounts(groups) {
  return groups.reduce(
    (sum, group) => sum.add(group._sum.amount ?? 0),
    new Prisma.Decimal(0),
  ).toFixed(2);
}

function methodGroups(groups) {
  return groups
    .map((group) => [
      group.method || 'OTHER',
      {
        count: group._count._all,
        amount: money(group._sum.amount),
      },
    ])
    .sort((left, right) => Number(right[1].amount) - Number(left[1].amount));
}

export function createSalesReportService(prisma, clock = () => new Date()) {
  return {
    async getSalesReport(period) {
      const now = clock();
      const range = getSalesRange(period, now);
      if (!(await isPhase7SchemaReady(prisma))) {
        throw new HttpError(503, 'Phase 7 payment migration has not been applied');
      }
      const [grossBuckets, refundBuckets] = await Promise.all([
        prisma.$queryRaw`
          SELECT
            FLOOR(EXTRACT(EPOCH FROM (
              payment."verifiedAt" - (${range.startAt}::timestamptz AT TIME ZONE 'UTC')
            )) / ${range.stepMs / 1000})::int AS bucket_index,
            SUM(allocation."amount") AS amount
          FROM "PaymentAllocation" AS allocation
          INNER JOIN "Payment" AS payment ON payment."id" = allocation."paymentId"
          WHERE payment."verificationStatus" = 'VERIFIED'
            AND payment."verifiedAt" >= (${range.startAt}::timestamptz AT TIME ZONE 'UTC')
            AND payment."verifiedAt" < (${range.endAt}::timestamptz AT TIME ZONE 'UTC')
          GROUP BY 1
        `,
        prisma.$queryRaw`
          SELECT
            FLOOR(EXTRACT(EPOCH FROM (
              refund."processedAt" - (${range.startAt}::timestamptz AT TIME ZONE 'UTC')
            )) / ${range.stepMs / 1000})::int AS bucket_index,
            SUM(refund."amount") AS amount
          FROM "PaymentRefund" AS refund
          INNER JOIN "Payment" AS payment ON payment."id" = refund."paymentId"
          WHERE refund."status" = 'PROCESSED'
            AND payment."verificationStatus" = 'VERIFIED'
            AND refund."processedAt" >= (${range.startAt}::timestamptz AT TIME ZONE 'UTC')
            AND refund."processedAt" < (${range.endAt}::timestamptz AT TIME ZONE 'UTC')
          GROUP BY 1
        `,
      ]);
      return buildSalesReport(
        period,
        now,
        salesBucketEvents(grossBuckets, range, 'allocation'),
        salesBucketEvents(refundBuckets, range, 'refund'),
      );
    },
    async getOperationalReport(range) {
      if (!validCategoryRanges.includes(range)) {
        throw new HttpError(400, 'range must be 7, 30, 90, or all');
      }
      const now = clock();
      const createdAt = {
        ...(range === 'all'
          ? {}
          : { gte: new Date(now.getTime() - Number(range) * 24 * 60 * 60 * 1000) }),
        lte: now,
      };
      if (!(await isPhase7SchemaReady(prisma))) {
        throw new HttpError(503, 'Phase 7 payment migration has not been applied');
      }
      const [
        paymentGroups,
        refundGroups,
        sessionGroups,
        reservationCount,
        upcomingReservationCount,
        reservations,
      ] = await prisma.$transaction([
        prisma.payment.groupBy({
          by: ['verificationStatus', 'method'],
          where: { createdAt },
          _count: { _all: true },
          _sum: { amount: true },
        }),
        prisma.paymentRefund.groupBy({
          by: ['status', 'method'],
          where: { createdAt },
          _count: { _all: true },
          _sum: { amount: true },
        }),
        prisma.gamingSession.groupBy({
          by: ['status'],
          where: {
            status: 'COMPLETED',
            OR: [
              { endAt: createdAt },
              { endAt: null, startAt: createdAt },
            ],
          },
          _count: { _all: true },
        }),
        prisma.reservation.count({ where: { startAt: createdAt } }),
        prisma.reservation.count({
          where: { status: 'CONFIRMED', startAt: { gt: now } },
        }),
        prisma.reservation.findMany({
          where: { startAt: createdAt },
          select: {
            id: true,
            startAt: true,
            status: true,
            station: { select: { stationNumber: true } },
          },
          orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
          take: 8,
        }),
      ]);

      const verifiedPayments = paymentGroups.filter(
        ({ verificationStatus }) => verificationStatus === 'VERIFIED',
      );
      const pendingPayments = paymentGroups.filter(({ verificationStatus }) => (
        ['PENDING', 'LATE_MANUAL_HANDLING'].includes(verificationStatus)
      ));
      const processedRefunds = refundGroups.filter(({ status }) => status === 'PROCESSED');
      return {
        verifiedPaymentCount: verifiedPayments.reduce((sum, group) => sum + group._count._all, 0),
        grossVerified: sumGroupAmounts(verifiedPayments),
        processedRefundCount: processedRefunds.reduce((sum, group) => sum + group._count._all, 0),
        refunded: sumGroupAmounts(processedRefunds),
        pendingPaymentCount: pendingPayments.reduce((sum, group) => sum + group._count._all, 0),
        upcomingReservationCount,
        sessionCount: sessionGroups.reduce((sum, group) => sum + group._count._all, 0),
        sessionGroups: sessionGroups.map(({ status, _count }) => [
          status,
          { count: _count._all, amount: 0 },
        ]),
        paymentMethods: methodGroups(verifiedPayments),
        refundMethods: methodGroups(processedRefunds),
        reservationCount,
        reservations,
      };
    },
    async getCategoryRevenue(range) {
      const now = clock();
      const period = getCategoryRevenueRange(range, now);
      if (!(await isPhase7SchemaReady(prisma))) {
        throw new HttpError(503, 'Phase 7 payment migration has not been applied');
      }
      const reportRange = { gte: period.startAt, lt: period.endAt };
      const [grossAllocations, refunds] = await Promise.all([
        prisma.paymentAllocation.findMany({
          where: {
            payment: {
              verificationStatus: 'VERIFIED',
              verifiedAt: reportRange,
            },
          },
          select: {
            amount: true,
            paymentId: true,
            payment: { select: { verificationStatus: true, verifiedAt: true } },
            session: {
              select: {
                categoryNameSnapshot: true,
                station: { select: { category: { select: { name: true } } } },
              },
            },
            reservation: {
              select: {
                categoryNameSnapshot: true,
                session: { select: { categoryNameSnapshot: true } },
                station: { select: { category: { select: { name: true } } } },
              },
            },
          },
        }),
        prisma.paymentRefund.findMany({
          where: {
            status: 'PROCESSED',
            processedAt: reportRange,
            payment: { verificationStatus: 'VERIFIED' },
          },
          select: {
            amount: true,
            paymentId: true,
            status: true,
            processedAt: true,
            payment: { select: { verificationStatus: true } },
          },
        }),
      ]);
      const paymentIds = [...new Set(refunds.map((refund) => refund.paymentId))];
      const refundAllocations = paymentIds.length === 0
        ? []
        : await prisma.paymentAllocation.findMany({
            where: {
              paymentId: { in: paymentIds },
              payment: { verificationStatus: 'VERIFIED' },
            },
            select: {
              amount: true,
              paymentId: true,
              session: {
                select: {
                  categoryNameSnapshot: true,
                  station: { select: { category: { select: { name: true } } } },
                },
              },
              reservation: {
                select: {
                  categoryNameSnapshot: true,
                  session: { select: { categoryNameSnapshot: true } },
                  station: { select: { category: { select: { name: true } } } },
                },
              },
            },
          });
      return buildCategoryRevenueReport(range, now, grossAllocations, refunds, refundAllocations);
    },
  };
}
