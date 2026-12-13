import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import { Prisma } from '@prisma/client';
import { test } from 'node:test';
import { prisma, disconnectPrisma } from './support/testDatabase.js';
import { configureIntegrationBusinessHours } from './support/businessHoursFixture.js';
import { createAuthenticate } from '../src/app/middleware/authenticate.js';
import { errorHandler, notFoundHandler } from '../src/app/middleware/errorHandler.js';
import { createReservationRouter } from '../src/app/modules/reservation/reservation.route.js';
import { createReservationService } from '../src/app/modules/reservation/reservation.services.js';
import { createPaymentRouter } from '../src/app/modules/payment/payment.route.js';
import { createPaymentService } from '../src/app/modules/payment/payment.services.js';
import { signAccessToken } from '../src/app/utils/jwt.js';

function futureSlot(offsetMinutes, durationMinutes = 30) {
  const now = new Date();
  const dhakaDateParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const dhakaDate = Object.fromEntries(
    dhakaDateParts
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, Number(value)]),
  );
  const nextDhakaMidnightUtc = Date.UTC(
    dhakaDate.year,
    dhakaDate.month - 1,
    dhakaDate.day + 1,
  ) - 6 * 60 * 60 * 1000;
  const startAt = new Date(nextDhakaMidnightUtc + offsetMinutes * 60 * 1000);
  const endAt = new Date(startAt.getTime() + durationMinutes * 60 * 1000);
  return { startAt, endAt };
}

async function request(baseUrl, path, { method = 'GET', body, token, headers: extraHeaders } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  Object.assign(headers, extraHeaders);
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

test('reservation API enforces policies, availability, access, and PostgreSQL locking', async (t) => {
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || 'reservation-test-secret-with-more-than-thirty-two-characters';

  const [phaseSixColumn] = await prisma.$queryRaw`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'GamingSession'
        AND column_name = 'durationMinutes'
    ) AS present
  `;
  const [reservationPricingColumns] = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS count
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'Reservation'
      AND column_name IN ('hourlyRateSnapshot', 'estimatedCost')
  `;
  const [phaseSevenPaymentColumns] = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS count
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'Payment'
      AND column_name IN ('reservationId', 'verificationStatus', 'holdId')
  `;
  if (!phaseSixColumn.present || reservationPricingColumns.count !== 2 || phaseSevenPaymentColumns.count !== 3) {
    t.skip('A required PostgreSQL migration is pending; reservation integration test requires Phase 5-7 columns');
    await disconnectPrisma();
    return;
  }

  const fixture = {
    users: [],
    categories: [],
    stations: [],
    sessions: [],
    reservations: [],
    holds: [],
    payments: [],
  };
  let server;
  let restoreBusinessHours;

  try {
    restoreBusinessHours = await configureIntegrationBusinessHours(prisma);

    for (const [name, role] of [
      ['Reservation Owner', 'OWNER'],
      ['Reservation Employee', 'EMPLOYEE'],
      ['Reservation Customer One', 'CUSTOMER'],
      ['Reservation Customer Two', 'CUSTOMER'],
    ]) {
      fixture.users.push(
        await prisma.user.create({
          data: {
            name,
            email: `reservation-${randomUUID()}@example.test`,
            passwordHash: 'integration-test-hash',
            role,
            status: 'ACTIVE',
          },
        }),
      );
    }

    const [owner, employee, customerOne, customerTwo] = fixture.users;
    const category = await prisma.stationCategory.create({
      data: { name: `Reservation ${randomUUID()}`, baseHourlyRate: '10.00' },
    });
    fixture.categories.push(category);

    async function createStation(status = 'AVAILABLE', hourlyRateOverride) {
      const station = await prisma.station.create({
        data: {
          stationNumber: `R-${randomUUID().slice(0, 8)}`,
          categoryId: category.id,
          status,
          ...(hourlyRateOverride ? { hourlyRateOverride } : {}),
        },
      });
      fixture.stations.push(station);
      return station;
    }

    const availableStation = await createStation('AVAILABLE', '10.00');
    const priceOverrideStation = await createStation('AVAILABLE', '120.00');
    const priceCategoryStation = await createStation();
    const conflictStation = await createStation();
    const guestStation = await createStation();
    const staffStation = await createStation();
    const maintenanceStation = await createStation('MAINTENANCE');
    const inactiveStation = await createStation('INACTIVE');
    const inUseStation = await createStation('IN_USE');
    const inUseWithoutSession = await createStation('IN_USE');
    const inUseWithoutEstimate = await createStation('IN_USE');
    const inUseWithStaleEstimate = await createStation('IN_USE');
    const concurrencyStation = await createStation();
    const duplicateReferenceStation = await createStation();
    const rejectedPaymentStation = await createStation();
    const holdConcurrencyStation = await createStation();
    const guestRepeatStation = await createStation();
    const latePaymentStation = await createStation();
    const lateTargetStation = await createStation();
    const cafeCancellationStation = await createStation();
    const forfeitureStation = await createStation();
    const guestPaymentStation = await createStation();
    const manualPaymentStation = await createStation();

    const validEstimate = new Date(Date.now() + 60 * 60 * 1000);
    const activeSession = await prisma.gamingSession.create({
      data: {
        stationId: inUseStation.id,
        startedById: employee.id,
        startAt: new Date(Date.now() - 10 * 60 * 1000),
        estimatedEndAt: validEstimate,
        status: 'ACTIVE',
      },
    });
    fixture.sessions.push(activeSession);

    const missingEstimateSession = await prisma.gamingSession.create({
      data: {
        stationId: inUseWithoutEstimate.id,
        startedById: employee.id,
        startAt: new Date(Date.now() - 10 * 60 * 1000),
        status: 'ACTIVE',
      },
    });
    fixture.sessions.push(missingEstimateSession);

    const staleEstimateSession = await prisma.gamingSession.create({
      data: {
        stationId: inUseWithStaleEstimate.id,
        startedById: employee.id,
        startAt: new Date(Date.now() - 60 * 60 * 1000),
        estimatedEndAt: new Date(Date.now() - 60 * 1000),
        status: 'ACTIVE',
      },
    });
    fixture.sessions.push(staleEstimateSession);

    const app = express();
    app.use(express.json());
    const paymentService = createPaymentService(prisma);
    app.use(
      '/api/reservations',
      createReservationRouter(
        createReservationService(prisma, paymentService),
        createAuthenticate(prisma),
      ),
    );
    app.use(
      '/api/payments',
      createPaymentRouter(paymentService, createAuthenticate(prisma)),
    );
    app.use(notFoundHandler);
    app.use(errorHandler);

    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const ownerToken = signAccessToken(owner);
    const employeeToken = signAccessToken(employee);
    const customerToken = signAccessToken(customerOne);
    const otherCustomerToken = signAccessToken(customerTwo);
    const createCustomerHold = async (station, offsetMinutes, token = customerToken) => {
      const slot = futureSlot(offsetMinutes);
      const response = await request(baseUrl, '/api/payments/holds', {
        method: 'POST',
        token,
        body: {
          stationId: station.id,
          startAt: slot.startAt.toISOString(),
          endAt: slot.endAt.toISOString(),
        },
      });
      if (response.status === 201) fixture.holds.push(response.body.data.hold.id);
      return { response, slot };
    };
    const submitProof = async (holdId, token, method = 'BKASH', reference = `proof-${randomUUID()}`) => {
      const response = await request(baseUrl, `/api/payments/hold/${holdId}/payment`, {
        method: 'POST',
        token,
        body: { method, reference },
      });
      if (response.status === 201) fixture.payments.push(response.body.data.payment.id);
      return response;
    };

    const guestRequestKey = `guest-request-${randomUUID()}`;
    const guestAccessToken = `guest-access-${randomUUID()}-${randomUUID()}`;
    const firstGuestSlot = futureSlot(390);
    const firstGuestInput = {
      stationId: guestRepeatStation.id,
      guestName: 'Repeat Booking Guest',
      guestContact: '01712345678',
      guestContactNormalized: '8801712345678',
      startAt: firstGuestSlot.startAt,
      endAt: firstGuestSlot.endAt,
    };
    const firstGuestHold = await paymentService.createGuestHold(
      firstGuestInput,
      guestRequestKey,
      guestAccessToken,
    );
    fixture.holds.push(firstGuestHold.id);
    const retriedGuestHold = await paymentService.createGuestHold(
      firstGuestInput,
      guestRequestKey,
      guestAccessToken,
    );
    assert.equal(retriedGuestHold.id, firstGuestHold.id);

    const secondGuestSlot = futureSlot(420);
    const secondGuestHold = await paymentService.createGuestHold(
      {
        ...firstGuestInput,
        startAt: secondGuestSlot.startAt,
        endAt: secondGuestSlot.endAt,
      },
      `guest-request-${randomUUID()}`,
      `guest-access-${randomUUID()}-${randomUUID()}`,
    );
    fixture.holds.push(secondGuestHold.id);
    assert.notEqual(secondGuestHold.id, firstGuestHold.id);
    await assert.rejects(
      paymentService.createGuestHold(
        firstGuestInput,
        `guest-overlap-${randomUUID()}`,
        `guest-access-${randomUUID()}-${randomUUID()}`,
      ),
      { statusCode: 409 },
    );

    assert.equal((await request(baseUrl, '/api/reservations')).status, 401);

    const overridePriceSlot = futureSlot(360, 45);
    const overridePriceCreate = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: priceOverrideStation.id,
        customerId: customerTwo.id,
        startAt: overridePriceSlot.startAt.toISOString(),
        endAt: overridePriceSlot.endAt.toISOString(),
      },
    });
    assert.equal(
      overridePriceCreate.status,
      201,
      `Reservation creation failed: ${JSON.stringify(overridePriceCreate.body, null, 2)}`,
    );
    const overridePriceReservation = overridePriceCreate.body.data.reservation;
    fixture.reservations.push(overridePriceReservation.id);
    assert.equal(
      overridePriceReservation.hourlyRateSnapshot,
      '120',
    );
    assert.equal(
      new Prisma.Decimal(overridePriceReservation.estimatedCost).toFixed(2),
      '90.00',
    );

    const categoryPriceSlot = futureSlot(420, 45);
    const categoryPriceCreate = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: priceCategoryStation.id,
        customerId: customerTwo.id,
        startAt: categoryPriceSlot.startAt.toISOString(),
        endAt: categoryPriceSlot.endAt.toISOString(),
      },
    });
    assert.equal(categoryPriceCreate.status, 201);
    const categoryPriceReservation = categoryPriceCreate.body.data.reservation;
    fixture.reservations.push(categoryPriceReservation.id);
    assert.equal(categoryPriceReservation.hourlyRateSnapshot, '10');
    assert.equal(
      new Prisma.Decimal(categoryPriceReservation.estimatedCost).toFixed(2),
      '7.50',
    );

    await prisma.station.update({
      where: { id: priceOverrideStation.id },
      data: { hourlyRateOverride: '400.00' },
    });
    await prisma.stationCategory.update({
      where: { id: category.id },
      data: { baseHourlyRate: '500.00' },
    });
    const overridePriceAfterRateChange = await request(
      baseUrl,
      `/api/reservations/${overridePriceReservation.id}`,
      { token: ownerToken },
    );
    const categoryPriceAfterRateChange = await request(
      baseUrl,
      `/api/reservations/${categoryPriceReservation.id}`,
      { token: ownerToken },
    );
    assert.equal(
      overridePriceAfterRateChange.body.data.reservation.hourlyRateSnapshot,
      '120',
    );
    assert.equal(
      new Prisma.Decimal(
        overridePriceAfterRateChange.body.data.reservation.estimatedCost,
      ).toFixed(2),
      '90.00',
    );
    assert.equal(
      categoryPriceAfterRateChange.body.data.reservation.hourlyRateSnapshot,
      '10',
    );
    assert.equal(
      new Prisma.Decimal(
        categoryPriceAfterRateChange.body.data.reservation.estimatedCost,
      ).toFixed(2),
      '7.50',
    );

    const ownSlot = futureSlot(60);
    const directCustomerReservation = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: customerToken,
      body: {
        stationId: availableStation.id,
        startAt: ownSlot.startAt.toISOString(),
        endAt: ownSlot.endAt.toISOString(),
      },
    });
    assert.equal(directCustomerReservation.status, 403);

    const holdRequestKey = `customer-hold-${randomUUID()}`;
    const holdCreate = await request(baseUrl, '/api/payments/holds', {
      method: 'POST',
      token: customerToken,
      headers: { 'idempotency-key': holdRequestKey },
      body: {
        stationId: availableStation.id,
        startAt: ownSlot.startAt.toISOString(),
        endAt: ownSlot.endAt.toISOString(),
      },
    });
    assert.equal(holdCreate.status, 201);
    const holdId = holdCreate.body.data.hold.id;
    fixture.holds.push(holdId);
    const duplicateHoldCreate = await request(baseUrl, '/api/payments/holds', {
      method: 'POST',
      token: customerToken,
      headers: { 'idempotency-key': holdRequestKey },
      body: {
        stationId: availableStation.id,
        startAt: ownSlot.startAt.toISOString(),
        endAt: ownSlot.endAt.toISOString(),
      },
    });
    assert.equal(duplicateHoldCreate.status, 201);
    assert.equal(duplicateHoldCreate.body.data.hold.id, holdId);
    const differentHoldSlot = futureSlot(90);
    const reusedHoldKey = await request(baseUrl, '/api/payments/holds', {
      method: 'POST',
      token: customerToken,
      headers: { 'idempotency-key': holdRequestKey },
      body: {
        stationId: availableStation.id,
        startAt: differentHoldSlot.startAt.toISOString(),
        endAt: differentHoldSlot.endAt.toISOString(),
      },
    });
    assert.equal(reusedHoldKey.status, 409);
    assert.equal(
      Date.parse(holdCreate.body.data.hold.expiresAt) - Date.parse(holdCreate.body.data.hold.createdAt),
      600000,
    );

    const cashProof = await request(baseUrl, `/api/payments/hold/${holdId}/payment`, {
      method: 'POST',
      token: customerToken,
      body: { method: 'CASH', reference: `cash-${randomUUID()}` },
    });
    assert.equal(cashProof.status, 400);

    const paymentReference = `hold-${randomUUID()}`;
    const submittedPayment = await submitProof(holdId, customerToken, 'BKASH', paymentReference);
    assert.equal(submittedPayment.status, 201);
    assert.equal(
      new Prisma.Decimal(submittedPayment.body.data.payment.amount).toFixed(2),
      '1.50',
    );
    assert.equal(submittedPayment.body.data.payment.verificationStatus, 'PENDING');
    const repeatedProof = await submitProof(holdId, customerToken, 'BKASH', paymentReference);
    assert.equal(repeatedProof.status, 409);

    const customerVerifyAttempt = await request(
      baseUrl,
      `/api/payments/holds/${holdId}/payments/${submittedPayment.body.data.payment.id}/verify`,
      { method: 'POST', token: customerToken, body: { approved: true } },
    );
    assert.equal(customerVerifyAttempt.status, 403);

    const verificationAttempts = await Promise.all(
      [ownerToken, employeeToken].map((token) =>
        request(
          baseUrl,
          `/api/payments/holds/${holdId}/payments/${submittedPayment.body.data.payment.id}/verify`,
          {
        method: 'POST',
            token,
            body: { approved: true },
          },
        ),
      ),
    );
    assert.deepEqual(
      verificationAttempts.map(({ status }) => status).sort(),
      [200, 409],
    );
    const verifiedPayment = verificationAttempts.find(({ status }) => status === 200);
    assert.equal(verifiedPayment.status, 200);
    assert.equal(verifiedPayment.body.data.payment.aggregatePaymentStatus, 'PARTIALLY_PAID');
    const reservationId = verifiedPayment.body.data.payment.reservationId;
    fixture.reservations.push(reservationId);
    const customerCreate = {
      status: 201,
      body: {
        data: {
          reservation: await prisma.reservation.findUnique({
            where: { id: reservationId },
          }),
        },
      },
    };
    assert.equal(customerCreate.body.data.reservation.status, 'CONFIRMED');
    assert.equal(customerCreate.body.data.reservation.customerId, customerOne.id);
    assert.equal(customerCreate.body.data.reservation.startAt.toISOString().endsWith('Z'), true);

    assert.equal(
      (await request(baseUrl, `/api/payments/${submittedPayment.body.data.payment.id}`, {
        token: otherCustomerToken,
      })).status,
      404,
    );
    assert.equal(
      (await request(
        baseUrl,
        `/api/payments/${submittedPayment.body.data.payment.id}/refund`,
        {
          method: 'POST',
          token: customerToken,
          body: {
            amount: '1.00',
            method: 'BKASH',
            reason: 'Customer must not approve refunds',
            requestKey: `customer-refund-${randomUUID()}`,
          },
        },
      )).status,
      403,
    );

    const duplicateReferenceHold = await createCustomerHold(duplicateReferenceStation, 150);
    assert.equal(duplicateReferenceHold.response.status, 201);
    const duplicateReferencePayment = await submitProof(
      duplicateReferenceHold.response.body.data.hold.id,
      customerToken,
      'BKASH',
      paymentReference,
    );
    assert.equal(duplicateReferencePayment.status, 409);

    const concurrentHoldSlot = futureSlot(180);
    const concurrentHoldAttempts = await Promise.all(
      [customerToken, otherCustomerToken].map((token) =>
        request(baseUrl, '/api/payments/holds', {
          method: 'POST',
          token,
          body: {
            stationId: holdConcurrencyStation.id,
            startAt: concurrentHoldSlot.startAt.toISOString(),
            endAt: concurrentHoldSlot.endAt.toISOString(),
          },
        }),
      ),
    );
    assert.deepEqual(
      concurrentHoldAttempts.map(({ status }) => status).sort(),
      [201, 409],
    );
    fixture.holds.push(
      ...concurrentHoldAttempts
        .filter(({ status }) => status === 201)
        .map(({ body }) => body.data.hold.id),
    );

    const rejectedHold = await createCustomerHold(rejectedPaymentStation, 210);
    assert.equal(rejectedHold.response.status, 201);
    const rejectedSubmission = await submitProof(
      rejectedHold.response.body.data.hold.id,
      customerToken,
    );
    assert.equal(rejectedSubmission.status, 201);
    const rejectedPaymentId = rejectedSubmission.body.data.payment.id;
    const rejectedVerification = await request(
      baseUrl,
      `/api/payments/holds/${rejectedHold.response.body.data.hold.id}/payments/${rejectedPaymentId}/verify`,
      { method: 'POST', token: employeeToken, body: { approved: false, note: 'Reference not found' } },
    );
    assert.equal(rejectedVerification.status, 200);
    assert.equal(rejectedVerification.body.data.payment.verificationStatus, 'REJECTED');
    assert.equal(await prisma.paymentAllocation.count({ where: { paymentId: rejectedPaymentId } }), 0);
    assert.equal(
      (await request(
        baseUrl,
        `/api/payments/holds/${rejectedHold.response.body.data.hold.id}/payments/${rejectedPaymentId}/verify`,
        { method: 'POST', token: employeeToken, body: { approved: true } },
      )).status,
      409,
    );

    const lateHold = await createCustomerHold(latePaymentStation, 240);
    assert.equal(lateHold.response.status, 201);
    const lateProof = await submitProof(lateHold.response.body.data.hold.id, customerToken);
    assert.equal(lateProof.status, 201);
    const latePaymentId = lateProof.body.data.payment.id;
    const expiredCreatedAt = new Date(Date.now() - 11 * 60 * 1000);
    await prisma.reservationHold.update({
      where: { id: lateHold.response.body.data.hold.id },
      data: {
        createdAt: expiredCreatedAt,
        expiresAt: new Date(expiredCreatedAt.getTime() + 10 * 60 * 1000),
      },
    });
    const reservationCountBeforeExpiry = await prisma.reservation.count();
    const expiredVerification = await request(
      baseUrl,
      `/api/payments/holds/${lateHold.response.body.data.hold.id}/payments/${latePaymentId}/verify`,
      { method: 'POST', token: employeeToken, body: { approved: true } },
    );
    assert.equal(expiredVerification.status, 409);
    assert.equal(await prisma.reservation.count(), reservationCountBeforeExpiry);
    assert.equal(
      (await prisma.reservationHold.findUnique({
        where: { id: lateHold.response.body.data.hold.id },
      })).status,
      'EXPIRED',
    );
    assert.equal(
      (await prisma.payment.findUnique({ where: { id: latePaymentId } })).verificationStatus,
      'LATE_MANUAL_HANDLING',
    );
    const reusedExpiredSlot = await request(baseUrl, '/api/payments/holds', {
      method: 'POST',
      token: customerToken,
      body: {
        stationId: latePaymentStation.id,
        startAt: lateHold.slot.startAt.toISOString(),
        endAt: lateHold.slot.endAt.toISOString(),
      },
    });
    assert.equal(reusedExpiredSlot.status, 201);
    fixture.holds.push(reusedExpiredSlot.body.data.hold.id);

    const lateTargetHold = await createCustomerHold(lateTargetStation, 300);
    assert.equal(lateTargetHold.response.status, 201);
    const lateTargetProof = await submitProof(
      lateTargetHold.response.body.data.hold.id,
      customerToken,
    );
    assert.equal(lateTargetProof.status, 201);
    const lateTargetVerification = await request(
      baseUrl,
      `/api/payments/holds/${lateTargetHold.response.body.data.hold.id}/payments/${lateTargetProof.body.data.payment.id}/verify`,
      { method: 'POST', token: employeeToken, body: { approved: true } },
    );
    assert.equal(lateTargetVerification.status, 200);
    const lateTargetReservationId = lateTargetVerification.body.data.payment.reservationId;
    fixture.reservations.push(lateTargetReservationId);
    assert.equal(
      (await request(baseUrl, `/api/payments/${latePaymentId}/apply-late`, {
        method: 'POST',
        token: employeeToken,
        body: { reservationId: lateTargetReservationId },
      })).status,
      409,
    );
    assert.equal(
      (await request(baseUrl, `/api/payments/${latePaymentId}/consent-late-application`, {
        method: 'POST',
        token: customerToken,
        body: { reservationId: lateTargetReservationId },
      })).status,
      201,
    );
    const appliedLatePayment = await request(
      baseUrl,
      `/api/payments/${latePaymentId}/apply-late`,
      {
        method: 'POST',
        token: employeeToken,
        body: { reservationId: lateTargetReservationId },
      },
    );
    assert.equal(appliedLatePayment.status, 200);
    assert.equal(appliedLatePayment.body.data.payment.reservationId, lateTargetReservationId);
    assert.equal(appliedLatePayment.body.data.payment.verificationStatus, 'VERIFIED');

    const cafeCancellationHold = await createCustomerHold(cafeCancellationStation, 360, otherCustomerToken);
    assert.equal(cafeCancellationHold.response.status, 201);
    const cafeCancellationProof = await submitProof(
      cafeCancellationHold.response.body.data.hold.id,
      otherCustomerToken,
    );
    assert.equal(cafeCancellationProof.status, 201);
    const cafeCancellationVerification = await request(
      baseUrl,
      `/api/payments/holds/${cafeCancellationHold.response.body.data.hold.id}/payments/${cafeCancellationProof.body.data.payment.id}/verify`,
      { method: 'POST', token: employeeToken, body: { approved: true } },
    );
    assert.equal(cafeCancellationVerification.status, 200);
    const cafeCancellationReservationId = cafeCancellationVerification.body.data.payment.reservationId;
    fixture.reservations.push(cafeCancellationReservationId);
    const cafeCancellation = await request(
      baseUrl,
      `/api/reservations/${cafeCancellationReservationId}/cancel`,
      { method: 'POST', token: employeeToken },
    );
    assert.equal(cafeCancellation.status, 200);
    assert.equal(cafeCancellation.body.data.reservation.status, 'CANCELLED');
    const cafeRefunds = await prisma.paymentRefund.findMany({
      where: { paymentId: cafeCancellationProof.body.data.payment.id },
    });
    assert.equal(cafeRefunds.length, 1);
    assert.equal(cafeRefunds[0].status, 'PROCESSED');
    assert.equal(cafeRefunds[0].approvedById, employee.id);
    assert.equal(
      cafeRefunds[0].amount.toFixed(2),
      new Prisma.Decimal(cafeCancellationProof.body.data.payment.amount).toFixed(2),
    );

    const forfeitureHold = await createCustomerHold(forfeitureStation, 420);
    assert.equal(forfeitureHold.response.status, 201);
    const forfeitureProof = await submitProof(
      forfeitureHold.response.body.data.hold.id,
      customerToken,
    );
    assert.equal(forfeitureProof.status, 201);
    const forfeitureVerification = await request(
      baseUrl,
      `/api/payments/holds/${forfeitureHold.response.body.data.hold.id}/payments/${forfeitureProof.body.data.payment.id}/verify`,
      { method: 'POST', token: employeeToken, body: { approved: true } },
    );
    assert.equal(forfeitureVerification.status, 200);
    const forfeitureReservationId = forfeitureVerification.body.data.payment.reservationId;
    fixture.reservations.push(forfeitureReservationId);
    await prisma.reservation.update({
      where: { id: forfeitureReservationId },
      data: { startAt: new Date(Date.now() - 60 * 1000) },
    });
    const noShow = await request(
      baseUrl,
      `/api/reservations/${forfeitureReservationId}/no-show`,
      { method: 'POST', token: employeeToken },
    );
    assert.equal(noShow.status, 200);
    assert.equal(noShow.body.data.reservation.status, 'NO_SHOW');
    assert.equal(
      (await request(
        baseUrl,
        `/api/payments/${forfeitureProof.body.data.payment.id}/refund`,
        {
          method: 'POST',
          token: employeeToken,
          body: {
            amount: '0.01',
            method: 'BKASH',
            reason: 'Attempt to refund a forfeited advance',
            requestKey: `forfeited-refund-${randomUUID()}`,
          },
        },
      )).status,
      409,
    );

    const guestPaymentSlot = futureSlot(480);
    const guestPaymentHoldResponse = await request(baseUrl, '/api/payments/holds', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: guestPaymentStation.id,
        guestName: 'Payment Guest',
       guestContact: '01712345679',
        startAt: guestPaymentSlot.startAt.toISOString(),
        endAt: guestPaymentSlot.endAt.toISOString(),
      },
    });
    assert.equal(
  guestPaymentHoldResponse.status,
  201,
  `Guest payment hold creation failed: ${JSON.stringify(guestPaymentHoldResponse.body, null, 2)}`
);
    const guestPaymentHoldId = guestPaymentHoldResponse.body.data.hold.id;
    fixture.holds.push(guestPaymentHoldId);
    const guestPaymentProof = await submitProof(guestPaymentHoldId, employeeToken);
    assert.equal(guestPaymentProof.status, 201);
    const guestPaymentVerification = await request(
      baseUrl,
      `/api/payments/holds/${guestPaymentHoldId}/payments/${guestPaymentProof.body.data.payment.id}/verify`,
      { method: 'POST', token: ownerToken, body: { approved: true } },
    );
    assert.equal(guestPaymentVerification.status, 200);
    const guestPaymentReservationId = guestPaymentVerification.body.data.payment.reservationId;
    fixture.reservations.push(guestPaymentReservationId);
    assert.equal(
      (await request(baseUrl, `/api/payments/${guestPaymentProof.body.data.payment.id}`, {
        token: customerToken,
      })).status,
      404,
    );
    assert.equal(
      (await request(baseUrl, `/api/payments/holds/${guestPaymentHoldId}`, {
        token: customerToken,
      })).status,
      404,
    );
    assert.equal(
      (await request(baseUrl, `/api/payments/reservation/${guestPaymentReservationId}`, {
        token: customerToken,
      })).status,
      404,
    );
    assert.equal(
      (await request(baseUrl, `/api/payments/${guestPaymentProof.body.data.payment.id}`, {
        token: employeeToken,
      })).status,
      200,
    );
    const customerPaymentList = await request(baseUrl, '/api/payments', {
      token: customerToken,
    });
    assert.equal(customerPaymentList.status, 200);
    assert.equal(
      customerPaymentList.body.data.payments.some(
        ({ id }) =>
          id === cafeCancellationProof.body.data.payment.id ||
          id === guestPaymentProof.body.data.payment.id,
      ),
      false,
    );
    assert.equal(
      (await request(
        baseUrl,
        `/api/payments/reservation/${cafeCancellationReservationId}`,
        { token: customerToken },
      )).status,
      404,
    );

    const manualSession = await prisma.gamingSession.create({
      data: {
        stationId: manualPaymentStation.id,
        customerId: customerOne.id,
        startedById: employee.id,
        startAt: new Date(Date.now() - 60 * 60 * 1000),
        endAt: new Date(),
        durationMinutes: '60.000000',
        appliedHourlyRate: '10.00',
        totalCharge: '10.00',
        status: 'COMPLETED',
      },
    });
    fixture.sessions.push(manualSession);
    const recordManual = (amount) =>
      request(baseUrl, '/api/payments/manual', {
        method: 'POST',
        token: employeeToken,
        body: { sessionId: manualSession.id, amount, method: 'CASH' },
      });
    const concurrentManualPayments = await Promise.all([
      recordManual('6.00'),
      recordManual('6.00'),
    ]);
    assert.deepEqual(
      concurrentManualPayments.map(({ status }) => status).sort(),
      [201, 409],
    );
    const firstManualPayment = concurrentManualPayments.find(({ status }) => status === 201);
    const firstManualPaymentId = firstManualPayment.body.data.payment.id;
    fixture.payments.push(firstManualPaymentId);
    assert.equal(firstManualPayment.body.data.payment.method, 'CASH');
    assert.equal(firstManualPayment.body.data.payment.verificationStatus, 'VERIFIED');
    const partialOutstanding = await request(
      baseUrl,
      `/api/payments/session/${manualSession.id}/outstanding`,
      { token: ownerToken },
    );
    assert.equal(partialOutstanding.body.data.outstanding, '4.00');
    assert.equal(partialOutstanding.body.data.paymentStatus, 'PARTIALLY_PAID');

    const secondManualPayment = await recordManual('4.00');
    assert.equal(secondManualPayment.status, 201);
    fixture.payments.push(secondManualPayment.body.data.payment.id);
    const settledOutstanding = await request(
      baseUrl,
      `/api/payments/session/${manualSession.id}/outstanding`,
      { token: ownerToken },
    );
    assert.equal(settledOutstanding.body.data.outstanding, '0.00');
    assert.equal(settledOutstanding.body.data.paymentStatus, 'PAID');
    assert.equal(await prisma.payment.count({ where: { sessionId: manualSession.id } }), 2);

    const refundAttempts = await Promise.all(
      [1, 2].map((attempt) =>
        request(baseUrl, `/api/payments/${firstManualPaymentId}/refund`, {
          method: 'POST',
          token: employeeToken,
          body: {
            amount: '4.00',
            method: 'CASH',
            reason: `Concurrent refund ${attempt}`,
            requestKey: `manual-refund-${randomUUID()}`,
          },
        }),
      ),
    );
    assert.deepEqual(
      refundAttempts.map(({ status }) => status).sort(),
      [201, 409],
    );
    const acceptedRefund = refundAttempts.find(({ status }) => status === 201);
    const duplicateRefund = await request(
      baseUrl,
      `/api/payments/${firstManualPaymentId}/refund`,
      {
        method: 'POST',
        token: employeeToken,
        body: {
          amount: acceptedRefund.body.data.refund.amount.toString(),
          method: acceptedRefund.body.data.refund.method,
          reason: acceptedRefund.body.data.refund.reason,
          requestKey: acceptedRefund.body.data.refund.requestKey,
        },
      },
    );
    assert.equal(duplicateRefund.status, 201);
    assert.equal(duplicateRefund.body.data.refund.id, acceptedRefund.body.data.refund.id);
    assert.equal(await prisma.paymentRefund.count({ where: { paymentId: firstManualPaymentId } }), 1);
    assert.equal(
      (await request(
        baseUrl,
        `/api/payments/${firstManualPaymentId}/refund`,
        {
          method: 'POST',
          token: employeeToken,
          body: {
            amount: '3.00',
            method: 'CASH',
            reason: 'Exceeds remaining refundable amount',
            requestKey: `oversized-refund-${randomUUID()}`,
          },
        },
      )).status,
      409,
    );
    const remainingRefund = await request(
      baseUrl,
      `/api/payments/${firstManualPaymentId}/refund`,
      {
        method: 'POST',
        token: employeeToken,
        body: {
          amount: '2.00',
          method: 'CASH',
          reason: 'Refund remaining amount',
          requestKey: `remaining-refund-${randomUUID()}`,
        },
      },
    );
    assert.equal(remainingRefund.status, 201);
    const partialRefundStatus = await request(
      baseUrl,
      `/api/payments/session/${manualSession.id}/outstanding`,
      { token: ownerToken },
    );
    assert.equal(partialRefundStatus.body.data.paymentStatus, 'PARTIALLY_REFUNDED');
    assert.equal(partialRefundStatus.body.data.outstanding, '6.00');
    const fullRefund = await request(
      baseUrl,
      `/api/payments/${secondManualPayment.body.data.payment.id}/refund`,
      {
        method: 'POST',
        token: employeeToken,
        body: {
          amount: '4.00',
          method: 'CASH',
          reason: 'Refund remaining session payment',
          requestKey: `full-session-refund-${randomUUID()}`,
        },
      },
    );
    assert.equal(fullRefund.status, 201);
    const refundedOutstanding = await request(
      baseUrl,
      `/api/payments/session/${manualSession.id}/outstanding`,
      { token: ownerToken },
    );
    assert.equal(refundedOutstanding.body.data.paymentStatus, 'REFUNDED');
    assert.equal(refundedOutstanding.body.data.outstanding, '10.00');

    const invalidCustomerIdentity = await request(baseUrl, '/api/payments/holds', {
      method: 'POST',
      token: customerToken,
      body: {
        stationId: availableStation.id,
        customerId: customerTwo.id,
        startAt: ownSlot.startAt.toISOString(),
        endAt: ownSlot.endAt.toISOString(),
      },
    });
    assert.equal(invalidCustomerIdentity.status, 400);

    const unauthorizedRead = await request(
      baseUrl,
      `/api/reservations/${customerCreate.body.data.reservation.id}`,
      { token: otherCustomerToken },
    );
    assert.equal(unauthorizedRead.status, 404);

    const unauthorizedCancel = await request(
      baseUrl,
      `/api/reservations/${customerCreate.body.data.reservation.id}/cancel`,
      { method: 'POST', token: otherCustomerToken },
    );
    assert.equal(unauthorizedCancel.status, 404);

    const customerHistory = await request(baseUrl, '/api/reservations', {
      token: customerToken,
    });
    assert.equal(customerHistory.status, 200);
    assert.deepEqual(
      customerHistory.body.data.reservations.map(({ id }) => id).sort(),
      [
        customerCreate.body.data.reservation.id,
        lateTargetReservationId,
        forfeitureReservationId,
      ].sort(),
    );

    const duplicateSlot = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: availableStation.id,
        customerId: customerTwo.id,
        startAt: ownSlot.startAt.toISOString(),
        endAt: ownSlot.endAt.toISOString(),
      },
    });
    assert.equal(duplicateSlot.status, 409);

    const availableConflict = await request(
      baseUrl,
      `/api/reservations/availability?stationId=${availableStation.id}&startAt=${encodeURIComponent(ownSlot.startAt.toISOString())}&endAt=${encodeURIComponent(ownSlot.endAt.toISOString())}`,
      { token: customerToken },
    );
    assert.equal(availableConflict.status, 200);
    assert.equal(availableConflict.body.data.available, false);
    assert.equal(availableConflict.body.data.reason, 'RESERVATION_CONFLICT');
    assert.equal('guestName' in availableConflict.body.data, false);

    const cancelled = await request(
      baseUrl,
      `/api/reservations/${customerCreate.body.data.reservation.id}/cancel`,
      { method: 'POST', token: customerToken },
    );
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.data.reservation.status, 'CANCELLED');
    fixture.reservations.push(cancelled.body.data.reservation.id);
    assert.equal(
      (await request(
        baseUrl,
        `/api/payments/${submittedPayment.body.data.payment.id}/refund`,
        {
          method: 'POST',
          token: employeeToken,
          body: {
            amount: '0.01',
            method: 'BKASH',
            reason: 'Customer-cancelled advance is forfeited',
            requestKey: `customer-cancel-refund-${randomUUID()}`,
          },
        },
      )).status,
      409,
    );
    assert.ok(
      await prisma.paymentAction.findFirst({
        where: {
          paymentId: submittedPayment.body.data.payment.id,
          action: 'FORFEITED',
        },
      }),
    );

    const retainedHistory = await request(baseUrl, '/api/reservations?status=CANCELLED', {
      token: customerToken,
    });
    assert.equal(retainedHistory.body.data.reservations.length, 1);
    assert.equal(retainedHistory.body.data.reservations[0].id, customerCreate.body.data.reservation.id);

    const repeatCancel = await request(
      baseUrl,
      `/api/reservations/${customerCreate.body.data.reservation.id}/cancel`,
      { method: 'POST', token: customerToken },
    );
    assert.equal(repeatCancel.status, 409);

    const staffSlot = futureSlot(180);
    const staffCreate = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: staffStation.id,
        customerId: customerTwo.id,
        startAt: staffSlot.startAt.toISOString(),
        endAt: staffSlot.endAt.toISOString(),
      },
    });
    assert.equal(staffCreate.status, 201);
    assert.equal(staffCreate.body.data.reservation.customerId, customerTwo.id);
    fixture.reservations.push(staffCreate.body.data.reservation.id);
    const employeeCancellation = await request(
      baseUrl,
      `/api/reservations/${staffCreate.body.data.reservation.id}/cancel`,
      { method: 'POST', token: employeeToken },
    );
    assert.equal(employeeCancellation.status, 200);
    assert.equal(employeeCancellation.body.data.reservation.status, 'CANCELLED');

    const userCountBeforeGuest = await prisma.user.count();
    const guestSlot = futureSlot(240);
    const guestCreate = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: guestStation.id,
        guestName: 'Test Guest',
        guestContact: '01712345680',
        startAt: guestSlot.startAt.toISOString(),
        endAt: guestSlot.endAt.toISOString(),
      },
    });
    assert.equal(guestCreate.status, 201);
    assert.equal(guestCreate.body.data.reservation.customerId, null);
    assert.equal(guestCreate.body.data.reservation.guestName, 'Test Guest');
    assert.equal(await prisma.user.count(), userCountBeforeGuest);
    fixture.reservations.push(guestCreate.body.data.reservation.id);

    const guestReadByCustomer = await request(
      baseUrl,
      `/api/reservations/${guestCreate.body.data.reservation.id}`,
      { token: customerToken },
    );
    assert.equal(guestReadByCustomer.status, 404);
    const guestReadByOwner = await request(
      baseUrl,
      `/api/reservations/${guestCreate.body.data.reservation.id}`,
      { token: ownerToken },
    );
    assert.equal(guestReadByOwner.status, 200);
   assert.equal(guestReadByOwner.body.data.reservation.guestContact, '01712345680');
    const ownerCancellation = await request(
      baseUrl,
      `/api/reservations/${guestCreate.body.data.reservation.id}/cancel`,
      { method: 'POST', token: ownerToken },
    );
    assert.equal(ownerCancellation.status, 200);
    assert.equal(ownerCancellation.body.data.reservation.status, 'CANCELLED');

    const noGuestName = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: ownerToken,
      body: {
        stationId: guestStation.id,
        guestContact: '01712345680',
        startAt: futureSlot(300).startAt.toISOString(),
        endAt: futureSlot(300).endAt.toISOString(),
      },
    });
    assert.equal(noGuestName.status, 400);

    const invalidStation = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: 'missing-station',
        customerId: customerTwo.id,
        startAt: futureSlot(360).startAt.toISOString(),
        endAt: futureSlot(360).endAt.toISOString(),
      },
    });
    assert.equal(invalidStation.status, 404);

    for (const station of [maintenanceStation, inactiveStation, inUseWithoutSession]) {
      const slot = futureSlot(420);
      const response = await request(baseUrl, '/api/reservations', {
        method: 'POST',
        token: employeeToken,
        body: {
          stationId: station.id,
          customerId: customerOne.id,
          startAt: slot.startAt.toISOString(),
          endAt: slot.endAt.toISOString(),
        },
      });
      assert.equal(response.status, 409);
    }

    const estimateTooEarly = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: inUseStation.id,
        customerId: customerOne.id,
        startAt: new Date(validEstimate.getTime() - 60 * 1000).toISOString(),
        endAt: new Date(validEstimate.getTime() + 30 * 60 * 1000).toISOString(),
      },
    });
    assert.equal(estimateTooEarly.status, 409);

    const estimateSlot = {
      startAt: validEstimate,
      endAt: new Date(validEstimate.getTime() + 30 * 60 * 1000),
    };
    const estimateAccepted = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: inUseStation.id,
        customerId: customerOne.id,
        startAt: estimateSlot.startAt.toISOString(),
        endAt: estimateSlot.endAt.toISOString(),
      },
    });
    assert.equal(estimateAccepted.status, 201);
    fixture.reservations.push(estimateAccepted.body.data.reservation.id);

    for (const station of [inUseWithoutEstimate, inUseWithStaleEstimate]) {
      const slot = futureSlot(480);
      const response = await request(baseUrl, '/api/reservations', {
        method: 'POST',
        token: employeeToken,
        body: {
          stationId: station.id,
          customerId: customerOne.id,
          startAt: slot.startAt.toISOString(),
          endAt: slot.endAt.toISOString(),
        },
      });
      assert.equal(response.status, 409);
    }

    for (const durationMinutes of [29, 301]) {
      const slot = futureSlot(540, durationMinutes);
      const response = await request(baseUrl, '/api/reservations', {
        method: 'POST',
        token: employeeToken,
        body: {
          stationId: availableStation.id,
          customerId: customerOne.id,
          startAt: slot.startAt.toISOString(),
          endAt: slot.endAt.toISOString(),
        },
      });
      assert.equal(response.status, 400);
    }

    const invalidTimezone = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: availableStation.id,
        customerId: customerOne.id,
        startAt: '2030-01-01T10:00:00',
        endAt: '2030-01-01T10:30:00',
      },
    });
    assert.equal(invalidTimezone.status, 400);

    const pastSlot = {
      startAt: new Date(Date.now() - 60 * 60 * 1000),
      endAt: new Date(Date.now() - 30 * 60 * 1000),
    };
    const pastReservation = await prisma.reservation.create({
      data: {
        stationId: availableStation.id,
        customerId: customerOne.id,
        createdById: employee.id,
        startAt: pastSlot.startAt,
        endAt: pastSlot.endAt,
        status: 'CONFIRMED',
      },
    });
    fixture.reservations.push(pastReservation.id);
    const lateCancel = await request(
      baseUrl,
      `/api/reservations/${pastReservation.id}/cancel`,
      { method: 'POST', token: ownerToken },
    );
    assert.equal(lateCancel.status, 409);

    const completedSlot = futureSlot(600);
    const completedReservation = await prisma.reservation.create({
      data: {
        stationId: conflictStation.id,
        customerId: customerOne.id,
        createdById: employee.id,
        startAt: completedSlot.startAt,
        endAt: completedSlot.endAt,
        status: 'COMPLETED',
      },
    });
    fixture.reservations.push(completedReservation.id);

    const noShowReservation = await prisma.reservation.create({
      data: {
        stationId: conflictStation.id,
        customerId: customerTwo.id,
        createdById: employee.id,
        startAt: completedSlot.startAt,
        endAt: completedSlot.endAt,
        status: 'NO_SHOW',
      },
    });
    fixture.reservations.push(noShowReservation.id);
    const completedCancellation = await request(
      baseUrl,
      `/api/reservations/${completedReservation.id}/cancel`,
      { method: 'POST', token: employeeToken },
    );
    assert.equal(completedCancellation.status, 409);

    const nonBlockingSlot = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: conflictStation.id,
        customerId: customerOne.id,
        startAt: completedSlot.startAt.toISOString(),
        endAt: completedSlot.endAt.toISOString(),
      },
    });
    assert.equal(nonBlockingSlot.status, 201);
    fixture.reservations.push(nonBlockingSlot.body.data.reservation.id);

    const maximumSlot = futureSlot(660, 300);
    const maximumDurationReservation = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: availableStation.id,
        customerId: customerOne.id,
        startAt: maximumSlot.startAt.toISOString(),
        endAt: maximumSlot.endAt.toISOString(),
      },
    });
    assert.equal(maximumDurationReservation.status, 201);
    fixture.reservations.push(maximumDurationReservation.body.data.reservation.id);

    const concurrentSlot = futureSlot(720);
    const concurrentRequests = await Promise.all(
      [
        { token: employeeToken, customerId: customerOne.id },
        { token: ownerToken, customerId: customerTwo.id },
      ].map(({ token, customerId }) =>
        request(baseUrl, '/api/reservations', {
          method: 'POST',
          token,
          body: {
            stationId: concurrencyStation.id,
            customerId,
            startAt: concurrentSlot.startAt.toISOString(),
            endAt: concurrentSlot.endAt.toISOString(),
          },
        }),
      ),
    );
    assert.deepEqual(
      concurrentRequests.map(({ status }) => status).sort(),
      [201, 409],
    );
    fixture.reservations.push(
      ...concurrentRequests
        .filter(({ status }) => status === 201)
        .map(({ body }) => body.data.reservation.id),
    );

    const employeeHistory = await request(baseUrl, '/api/reservations', {
      token: employeeToken,
    });
    assert.equal(employeeHistory.status, 200);
    assert.ok(
      employeeHistory.body.data.reservations.some(
        ({ id }) => id === guestCreate.body.data.reservation.id,
      ),
    );
  } finally {
    if (server?.listening) {
      server.close();
      await once(server, 'close');
    }
    try {
      const sessionIds = fixture.sessions.map(({ id }) => id);
      const paymentFilters = [];
      if (fixture.holds.length) paymentFilters.push({ holdId: { in: fixture.holds } });
      if (fixture.reservations.length) paymentFilters.push({ reservationId: { in: fixture.reservations } });
      if (sessionIds.length) paymentFilters.push({ sessionId: { in: sessionIds } });
      const relatedPayments = paymentFilters.length
        ? await prisma.payment.findMany({
            where: { OR: paymentFilters },
            select: { id: true },
          })
        : [];
      const paymentIds = [...new Set([
        ...fixture.payments,
        ...relatedPayments.map(({ id }) => id),
      ])];
      const refundRows = paymentIds.length
        ? await prisma.paymentRefund.findMany({
            where: { paymentId: { in: paymentIds } },
            select: { id: true },
          })
        : [];

      const actionFilters = [];
      if (paymentIds.length) actionFilters.push({ paymentId: { in: paymentIds } });
      if (refundRows.length) actionFilters.push({ refundId: { in: refundRows.map(({ id }) => id) } });
      if (fixture.holds.length) actionFilters.push({ holdId: { in: fixture.holds } });
      if (fixture.reservations.length) actionFilters.push({ reservationId: { in: fixture.reservations } });
      if (sessionIds.length) actionFilters.push({ sessionId: { in: sessionIds } });
      if (actionFilters.length) {
        await prisma.paymentAction.deleteMany({ where: { OR: actionFilters } });
      }
      if (paymentIds.length) {
        await prisma.paymentRefund.deleteMany({ where: { paymentId: { in: paymentIds } } });
        await prisma.paymentAllocation.deleteMany({ where: { paymentId: { in: paymentIds } } });
        await prisma.payment.deleteMany({ where: { id: { in: paymentIds } } });
      }
      if (sessionIds.length) {
        await prisma.gamingSession.deleteMany({ where: { id: { in: sessionIds } } });
      }
      if (fixture.holds.length) {
        await prisma.reservationHold.deleteMany({ where: { id: { in: fixture.holds } } });
      }
      if (fixture.reservations.length) {
        await prisma.reservation.deleteMany({ where: { id: { in: fixture.reservations } } });
      }
      if (fixture.stations.length) {
        await prisma.station.deleteMany({
          where: { id: { in: fixture.stations.map(({ id }) => id) } },
        });
      }
      if (fixture.categories.length) {
        await prisma.stationCategory.deleteMany({
          where: { id: { in: fixture.categories.map(({ id }) => id) } },
        });
      }
      if (fixture.users.length) {
        await prisma.user.deleteMany({
          where: { id: { in: fixture.users.map(({ id }) => id) } },
        });
      }
    } finally {
      try {
        await restoreBusinessHours?.();
      } finally {
        await disconnectPrisma();
      }
    }
  }
});
