import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import { createAuthenticate } from '../src/app/middleware/authenticate.js';
import { errorHandler, notFoundHandler } from '../src/app/middleware/errorHandler.js';
import { createSalesReportRouter } from '../src/app/modules/reporting/salesReport.route.js';
import {
  buildCategoryRevenueReport,
  buildSalesReport,
  createSalesReportService,
  getCategoryRevenueRange,
  getSalesRange,
} from '../src/app/modules/reporting/salesReport.service.js';
import { signAccessToken } from '../src/app/utils/jwt.js';

const now = new Date('2026-12-02T06:00:00.000Z');
const verified = { verificationStatus: 'VERIFIED', verifiedAt: '2026-12-02T00:30:00.000Z' };

test('daily, weekly, and monthly ranges use Asia/Dhaka calendar boundaries', () => {
  const daily = getSalesRange('daily', now);
  const weekly = getSalesRange('weekly', now);
  const monthly = getSalesRange('monthly', now);

  assert.equal(daily.startAt.toISOString(), '2026-12-01T18:00:00.000Z');
  assert.equal(daily.buckets.length, 24);
  assert.equal(weekly.startAt.toISOString(), '2026-11-25T18:00:00.000Z');
  assert.equal(weekly.buckets.length, 7);
  assert.equal(monthly.startAt.toISOString(), '2026-11-30T18:00:00.000Z');
  assert.equal(monthly.buckets.length, 31);
  assert.equal(monthly.endAt.toISOString(), '2026-12-31T18:00:00.000Z');
});

test('sales totals count verified allocations once and subtract only processed refunds', () => {
  const report = buildSalesReport('daily', now, [
    { amount: '100.50', payment: verified },
    { amount: '20.00', payment: verified },
    { amount: '800.00', payment: { ...verified, verificationStatus: 'PENDING' } },
    { amount: '90.00', payment: { verificationStatus: 'VERIFIED', verifiedAt: null } },
    {
      amount: '75.00',
      payment: { ...verified, verifiedAt: '2026-12-02T18:00:00.000Z' },
    },
  ], [
    {
      amount: '25.25',
      status: 'PROCESSED',
      processedAt: '2026-12-02T02:00:00.000Z',
      payment: { verificationStatus: 'VERIFIED' },
    },
    {
      amount: '99.00',
      status: 'PENDING',
      processedAt: '2026-12-02T02:00:00.000Z',
      payment: { verificationStatus: 'VERIFIED' },
    },
    {
      amount: '40.00',
      status: 'PROCESSED',
      processedAt: '2026-12-02T02:00:00.000Z',
      payment: { verificationStatus: 'PENDING' },
    },
  ]);

  assert.deepEqual(report.totals, {
    gross: '120.50',
    refunds: '25.25',
    net: '95.25',
  });
  assert.equal(report.buckets[6].gross, '120.50');
  assert.equal(report.buckets[8].refunds, '25.25');
  assert.equal(report.buckets[8].net, '-25.25');
  assert.equal(report.buckets[0].gross, '0.00');
  assert.equal(report.timezone, 'Asia/Dhaka');
});

test('empty periods produce explicit zero totals and period-sized buckets', () => {
  const report = buildSalesReport('monthly', now, [], []);
  assert.deepEqual(report.totals, { gross: '0.00', refunds: '0.00', net: '0.00' });
  assert.equal(report.buckets.length, 31);
  assert.ok(report.buckets.every((bucket) => (
    bucket.gross === '0.00' && bucket.refunds === '0.00' && bucket.net === '0.00'
  )));
});

test('category revenue attributes reservations to saved category snapshots and prorates refunds', () => {
  const sessionAllocation = (paymentId, amount, categoryNameSnapshot) => ({
    paymentId,
    amount,
    payment: verified,
    session: { categoryNameSnapshot },
  });
  const reservationAllocation = (paymentId, amount, categoryNameSnapshot) => ({
    paymentId,
    amount,
    payment: verified,
    reservation: { categoryNameSnapshot },
  });
  const report = buildCategoryRevenueReport('7', now, [
    reservationAllocation('p1', '75.00', 'Console'),
    sessionAllocation('p1', '25.00', 'VR'),
    sessionAllocation('p2', '50.00', 'Console'),
    { ...sessionAllocation('p3', '900.00', 'Pending'), payment: { verificationStatus: 'PENDING' } },
  ], [{
    paymentId: 'p1',
    amount: '20.00',
    status: 'PROCESSED',
    processedAt: '2026-12-02T02:00:00.000Z',
    payment: { verificationStatus: 'VERIFIED' },
  }], [
    reservationAllocation('p1', '75.00', 'Console'),
    sessionAllocation('p1', '25.00', 'VR'),
  ]);

  assert.deepEqual(report.categories, [
    { name: 'Console', gross: '125.00', refunds: '15.00', net: '110.00', percentage: 84.6 },
    { name: 'VR', gross: '25.00', refunds: '5.00', net: '20.00', percentage: 15.4 },
  ]);
  assert.deepEqual(report.totals, { gross: '150.00', refunds: '20.00', net: '130.00' });
  assert.equal(report.timezone, 'Asia/Dhaka');
  assert.equal(getCategoryRevenueRange('7', now).startAt.toISOString(), '2026-11-25T18:00:00.000Z');
});

test('sales report fails clearly when the Phase 7 payment migration is absent', async () => {
  const service = createSalesReportService({
    async $queryRaw() {
      return [{ ready: false }];
    },
  }, () => now);
  await assert.rejects(service.getSalesReport('daily'), {
    statusCode: 503,
    message: 'Phase 7 payment migration has not been applied',
  });
});

test('sales endpoint is Owner-only and exposes aggregated records, not payment details', async () => {
  process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';
  const users = [
    { id: 'owner-1', role: 'OWNER', status: 'ACTIVE' },
    { id: 'employee-1', role: 'EMPLOYEE', status: 'ACTIVE' },
    { id: 'customer-1', role: 'CUSTOMER', status: 'ACTIVE' },
  ];
  const calls = [];
  const prisma = {
    async $queryRaw() {
      return [{ ready: true }];
    },
    user: {
      async findUnique({ where }) {
        return users.find(({ id }) => id === where.id) ?? null;
      },
    },
    paymentAllocation: {
      async findMany(query) {
        calls.push(['allocations', query]);
        return [{ amount: '120.50', payment: verified }];
      },
    },
    paymentRefund: {
      async findMany(query) {
        calls.push(['refunds', query]);
        return [{
          amount: '20.50',
          status: 'PROCESSED',
          processedAt: '2026-12-02T02:00:00.000Z',
          payment: { verificationStatus: 'VERIFIED' },
        }];
      },
    },
  };
  const app = express();
  app.use('/api/reports', createSalesReportRouter(
    createSalesReportService(prisma, () => now),
    createAuthenticate(prisma),
  ));
  app.use(notFoundHandler);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const tokens = Object.fromEntries(users.map((user) => [
    user.role,
    signAccessToken(user),
  ]));

  async function get(path, token) {
    const response = await fetch(`${baseUrl}${path}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    return { status: response.status, body: await response.json() };
  }

  try {
    assert.equal((await get('/api/reports/sales?period=daily')).status, 401);
    assert.equal((await get('/api/reports/sales?period=daily', tokens.EMPLOYEE)).status, 403);
    assert.equal((await get('/api/reports/sales?period=daily', tokens.CUSTOMER)).status, 403);
    const response = await get('/api/reports/sales?period=daily', tokens.OWNER);
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.data.report.totals, {
      gross: '120.50',
      refunds: '20.50',
      net: '100.00',
    });
    assert.deepEqual(
      Object.keys(response.body.data.report).sort(),
      ['buckets', 'endAt', 'period', 'startAt', 'timezone', 'totals'].sort(),
    );
    assert.equal(calls[0][1].where.payment.verificationStatus, 'VERIFIED');
    assert.deepEqual(calls[0][1].where.payment.verifiedAt, {
      gte: new Date('2026-12-01T18:00:00.000Z'),
      lt: new Date('2026-12-02T18:00:00.000Z'),
    });
    assert.equal(calls[1][1].where.status, 'PROCESSED');
    assert.equal(calls[1][1].where.payment.verificationStatus, 'VERIFIED');
    assert.equal((await get('/api/reports/sales?period=yearly', tokens.OWNER)).status, 400);
    assert.equal((await get('/api/reports/sales?period=daily&customerId=customer-1', tokens.OWNER)).status, 400);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
