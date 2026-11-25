import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import { Prisma } from '@prisma/client';
import { test } from 'node:test';
import { prisma, disconnectPrisma } from '../src/app/lib/prisma.js';
import { createAuthenticate } from '../src/app/middleware/authenticate.js';
import { errorHandler, notFoundHandler } from '../src/app/middleware/errorHandler.js';
import { createReservationRouter } from '../src/app/modules/reservation/reservation.route.js';
import { createReservationService } from '../src/app/modules/reservation/reservation.services.js';
import { signAccessToken } from '../src/app/utils/jwt.js';

function futureSlot(offsetMinutes, durationMinutes = 30) {
  const startAt = new Date(Date.now() + offsetMinutes * 60 * 1000);
  const endAt = new Date(startAt.getTime() + durationMinutes * 60 * 1000);
  return { startAt, endAt };
}

async function request(baseUrl, path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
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
  if (!phaseSixColumn.present || reservationPricingColumns.count !== 2) {
    t.skip('A required PostgreSQL migration is pending; reservation integration test requires it');
    await disconnectPrisma();
    return;
  }

  const fixture = {
    users: [],
    categories: [],
    stations: [],
    sessions: [],
    reservations: [],
  };
  let server;

  try {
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

    const availableStation = await createStation();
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
    app.use(
      '/api/reservations',
      createReservationRouter(
        createReservationService(prisma),
        createAuthenticate(prisma),
      ),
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
    assert.equal(overridePriceCreate.status, 201);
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
    const customerCreate = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: customerToken,
      body: {
        stationId: availableStation.id,
        startAt: ownSlot.startAt.toISOString(),
        endAt: ownSlot.endAt.toISOString(),
      },
    });
    assert.equal(customerCreate.status, 201);
    assert.equal(customerCreate.body.data.reservation.status, 'CONFIRMED');
    assert.equal(customerCreate.body.data.reservation.customerId, customerOne.id);
    assert.equal(customerCreate.body.data.reservation.startAt.endsWith('Z'), true);
    fixture.reservations.push(customerCreate.body.data.reservation.id);

    const invalidCustomerIdentity = await request(baseUrl, '/api/reservations', {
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
      customerHistory.body.data.reservations.map(({ id }) => id),
      [customerCreate.body.data.reservation.id],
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
        guestContact: 'test-contact',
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
    assert.equal(guestReadByOwner.body.data.reservation.guestContact, 'test-contact');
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
        guestContact: 'contact-only',
        startAt: futureSlot(300).startAt.toISOString(),
        endAt: futureSlot(300).endAt.toISOString(),
      },
    });
    assert.equal(noGuestName.status, 400);

    const invalidStation = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: customerToken,
      body: {
        stationId: 'missing-station',
        startAt: futureSlot(360).startAt.toISOString(),
        endAt: futureSlot(360).endAt.toISOString(),
      },
    });
    assert.equal(invalidStation.status, 404);

    for (const station of [maintenanceStation, inactiveStation, inUseWithoutSession]) {
      const slot = futureSlot(420);
      const response = await request(baseUrl, '/api/reservations', {
        method: 'POST',
        token: customerToken,
        body: {
          stationId: station.id,
          startAt: slot.startAt.toISOString(),
          endAt: slot.endAt.toISOString(),
        },
      });
      assert.equal(response.status, 409);
    }

    const estimateTooEarly = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: customerToken,
      body: {
        stationId: inUseStation.id,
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
      token: customerToken,
      body: {
        stationId: inUseStation.id,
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
        token: customerToken,
        body: {
          stationId: station.id,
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
        token: customerToken,
        body: {
          stationId: availableStation.id,
          startAt: slot.startAt.toISOString(),
          endAt: slot.endAt.toISOString(),
        },
      });
      assert.equal(response.status, 400);
    }

    const invalidTimezone = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: customerToken,
      body: {
        stationId: availableStation.id,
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
      token: customerToken,
      body: {
        stationId: conflictStation.id,
        startAt: completedSlot.startAt.toISOString(),
        endAt: completedSlot.endAt.toISOString(),
      },
    });
    assert.equal(nonBlockingSlot.status, 201);
    fixture.reservations.push(nonBlockingSlot.body.data.reservation.id);

    const maximumSlot = futureSlot(660, 300);
    const maximumDurationReservation = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: customerToken,
      body: {
        stationId: availableStation.id,
        startAt: maximumSlot.startAt.toISOString(),
        endAt: maximumSlot.endAt.toISOString(),
      },
    });
    assert.equal(maximumDurationReservation.status, 201);
    fixture.reservations.push(maximumDurationReservation.body.data.reservation.id);

    const concurrentSlot = futureSlot(720);
    const concurrentRequests = await Promise.all(
      [customerToken, otherCustomerToken].map((token) =>
        request(baseUrl, '/api/reservations', {
          method: 'POST',
          token,
          body: {
            stationId: concurrencyStation.id,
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
    if (fixture.reservations.length) {
      await prisma.reservation.deleteMany({
        where: { id: { in: fixture.reservations } },
      });
    }
    if (fixture.sessions.length) {
      await prisma.gamingSession.deleteMany({
        where: { id: { in: fixture.sessions.map(({ id }) => id) } },
      });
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
    await disconnectPrisma();
  }
});
