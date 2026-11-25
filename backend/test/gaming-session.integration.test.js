import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import { Prisma } from '@prisma/client';
import { test } from 'node:test';
import { prisma, disconnectPrisma } from '../src/app/lib/prisma.js';
import { createAuthenticate } from '../src/app/middleware/authenticate.js';
import { errorHandler, notFoundHandler } from '../src/app/middleware/errorHandler.js';
import { createGamingSessionRouter } from '../src/app/modules/gamingSession/gamingSession.route.js';
import { createGamingSessionService } from '../src/app/modules/gamingSession/gamingSession.services.js';
import { createReservationRouter } from '../src/app/modules/reservation/reservation.route.js';
import { createReservationService } from '../src/app/modules/reservation/reservation.services.js';
import { signAccessToken } from '../src/app/utils/jwt.js';

function futureDate(minutes) {
  return new Date(Date.now() + minutes * 60 * 1000);
}

function futureSlot(startMinutes, durationMinutes = 30) {
  const startAt = futureDate(startMinutes);
  return {
    startAt,
    endAt: new Date(startAt.getTime() + durationMinutes * 60 * 1000),
  };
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

async function phaseSixMigrationIsApplied() {
  const [column] = await prisma.$queryRaw`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'GamingSession'
        AND column_name = 'durationMinutes'
    ) AS present
  `;
  const indexes = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS count
    FROM pg_indexes
    WHERE schemaname = current_schema()
      AND tablename = 'GamingSession'
      AND indexname IN (
        'GamingSession_reservationId_key',
        'GamingSession_one_active_per_station_key'
      )
  `;
  const reservationPricingColumns = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS count
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'Reservation'
      AND column_name IN ('hourlyRateSnapshot', 'estimatedCost')
  `;
  return (
    Boolean(column.present) &&
    indexes[0].count === 2 &&
    reservationPricingColumns[0].count === 2
  );
}

test('gaming session API enforces lifecycle, billing inputs, permissions, and concurrency', async (t) => {
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || 'gaming-session-test-secret-with-more-than-thirty-two-characters';

  if (!(await phaseSixMigrationIsApplied())) {
    t.skip('Phase 6 migration is pending; PostgreSQL integration tests run after approval/application');
    await disconnectPrisma();
    return;
  }

  const fixture = {
    users: [],
    categories: [],
    stations: [],
    reservations: [],
    sessions: [],
  };
  let server;

  try {
    for (const [name, role] of [
      ['Session Owner', 'OWNER'],
      ['Session Employee', 'EMPLOYEE'],
      ['Session Customer One', 'CUSTOMER'],
      ['Session Customer Two', 'CUSTOMER'],
    ]) {
      fixture.users.push(
        await prisma.user.create({
          data: {
            name,
            email: `session-${randomUUID()}@example.test`,
            passwordHash: 'integration-test-hash',
            role,
            status: 'ACTIVE',
          },
        }),
      );
    }
    const [owner, employee, customerOne, customerTwo] = fixture.users;

    const category = await prisma.stationCategory.create({
      data: { name: `Session ${randomUUID()}`, baseHourlyRate: '120.00' },
    });
    fixture.categories.push(category);

    async function createStation({ status = 'AVAILABLE', hourlyRateOverride = null } = {}) {
      const station = await prisma.station.create({
        data: {
          stationNumber: `S-${randomUUID().slice(0, 8)}`,
          categoryId: category.id,
          status,
          hourlyRateOverride,
        },
      });
      fixture.stations.push(station);
      return station;
    }

    const snapshotStation = await createStation({ hourlyRateOverride: '150.00' });
    const guestStation = await createStation();
    const linkedStation = await createStation({
      hourlyRateOverride: '175.00',
    });
    const alternateStation = await createStation();
    const estimateStation = await createStation();
    const concurrentStation = await createStation();
    const reservationRaceStation = await createStation();
    const maintenanceStation = await createStation({ status: 'MAINTENANCE' });
    const inactiveStation = await createStation({ status: 'INACTIVE' });

    const app = express();
    app.use(express.json());
    const authenticate = createAuthenticate(prisma);
    app.use(
      '/api/sessions',
      createGamingSessionRouter(createGamingSessionService(prisma), authenticate),
    );
    app.use(
      '/api/reservations',
      createReservationRouter(createReservationService(prisma), authenticate),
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

    assert.equal((await request(baseUrl, '/api/sessions/active')).status, 401);
    assert.equal(
      (await request(baseUrl, '/api/sessions/active', { token: customerToken })).status,
      403,
    );

    const missingStation = await request(baseUrl, '/api/sessions', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: 'missing-station',
        customerId: customerOne.id,
        estimatedEndAt: futureDate(60).toISOString(),
      },
    });
    assert.equal(missingStation.status, 404);

    const missingCustomer = await request(baseUrl, '/api/sessions', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: snapshotStation.id,
        customerId: 'missing-customer',
        estimatedEndAt: futureDate(60).toISOString(),
      },
    });
    assert.equal(missingCustomer.status, 404);

    for (const station of [maintenanceStation, inactiveStation]) {
      const rejected = await request(baseUrl, '/api/sessions', {
        method: 'POST',
        token: employeeToken,
        body: {
          stationId: station.id,
          customerId: customerOne.id,
          estimatedEndAt: futureDate(60).toISOString(),
        },
      });
      assert.equal(rejected.status, 409);
    }

    const snapshotStart = await request(baseUrl, '/api/sessions', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: snapshotStation.id,
        customerId: customerOne.id,
        estimatedEndAt: futureDate(120).toISOString(),
      },
    });
    assert.equal(snapshotStart.status, 201);
    const snapshotSession = snapshotStart.body.data.session;
    fixture.sessions.push(snapshotSession.id);
    assert.equal(snapshotSession.status, 'ACTIVE');
    assert.equal(snapshotSession.customerId, customerOne.id);
    assert.equal(snapshotSession.appliedHourlyRate, '150');
    assert.equal(
      (await prisma.station.findUnique({ where: { id: snapshotStation.id } })).status,
      'IN_USE',
    );

    const duplicateActive = await request(baseUrl, '/api/sessions', {
      method: 'POST',
      token: ownerToken,
      body: {
        stationId: snapshotStation.id,
        customerId: customerTwo.id,
        estimatedEndAt: futureDate(90).toISOString(),
      },
    });
    assert.equal(duplicateActive.status, 409);

    const activeList = await request(baseUrl, '/api/sessions/active', {
      token: ownerToken,
    });
    assert.equal(activeList.status, 200);
    assert.ok(
      activeList.body.data.sessions.some(({ id }) => id === snapshotSession.id),
    );

    const estimateUpdate = await request(
      baseUrl,
      `/api/sessions/${snapshotSession.id}/estimated-end`,
      {
        method: 'PATCH',
        token: employeeToken,
        body: { estimatedEndAt: futureDate(100).toISOString() },
      },
    );
    assert.equal(estimateUpdate.status, 200);

    await prisma.gamingSession.update({
      where: { id: snapshotSession.id },
      data: { startAt: new Date(Date.now() - 45 * 60 * 1000) },
    });
    await prisma.station.update({
      where: { id: snapshotStation.id },
      data: { hourlyRateOverride: '400.00' },
    });
    await prisma.stationCategory.update({
      where: { id: category.id },
      data: { baseHourlyRate: '500.00' },
    });
    await new Promise((resolve) => setTimeout(resolve, 5));

    const completedSnapshot = await request(
      baseUrl,
      `/api/sessions/${snapshotSession.id}/complete`,
      { method: 'POST', token: employeeToken },
    );
    assert.equal(completedSnapshot.status, 200);
    assert.equal(completedSnapshot.body.data.session.status, 'COMPLETED');
    assert.equal(completedSnapshot.body.data.session.appliedHourlyRate, '150');
    const completedSnapshotRecord = await prisma.gamingSession.findUnique({
      where: { id: snapshotSession.id },
      select: { startAt: true, endAt: true },
    });
    const expectedSnapshotCharge = new Prisma.Decimal('150')
      .mul(
        completedSnapshotRecord.endAt.getTime() -
          completedSnapshotRecord.startAt.getTime(),
      )
      .div(60 * 60 * 1000)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      .toString();
    assert.equal(
      completedSnapshot.body.data.session.totalCharge,
      expectedSnapshotCharge,
    );
    assert.ok(Number(completedSnapshot.body.data.session.durationMinutes) > 0);
    assert.equal(
      (await prisma.station.findUnique({ where: { id: snapshotStation.id } })).status,
      'AVAILABLE',
    );

    const guestUserCount = await prisma.user.count();
    const guestStart = await request(baseUrl, '/api/sessions', {
      method: 'POST',
      token: ownerToken,
      body: {
        stationId: guestStation.id,
        guestName: 'Session Guest',
        guestContact: 'session-contact',
        estimatedEndAt: futureDate(60).toISOString(),
      },
    });
    assert.equal(guestStart.status, 201);
    const guestSession = guestStart.body.data.session;
    fixture.sessions.push(guestSession.id);
    assert.equal(guestSession.guestName, 'Session Guest');
    assert.equal(guestSession.guestContact, 'session-contact');
    assert.equal(guestSession.appliedHourlyRate, '500');
    assert.equal(await prisma.user.count(), guestUserCount);
    assert.equal(
      (
        await request(baseUrl, `/api/sessions/${guestSession.id}`, {
          token: customerToken,
        })
      ).status,
      403,
    );

    const guestWithoutName = await request(baseUrl, '/api/sessions', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: alternateStation.id,
        guestContact: 'contact-only',
        estimatedEndAt: futureDate(60).toISOString(),
      },
    });
    assert.equal(guestWithoutName.status, 400);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const guestCompleted = await request(
      baseUrl,
      `/api/sessions/${guestSession.id}/complete`,
      { method: 'POST', token: ownerToken },
    );
    assert.equal(guestCompleted.status, 200);

    const linkedSlot = futureSlot(90, 45);
    const linkedReservationResponse = await request(
      baseUrl,
      '/api/reservations',
      {
        method: 'POST',
        token: employeeToken,
        body: {
          stationId: linkedStation.id,
          customerId: customerTwo.id,
          startAt: linkedSlot.startAt.toISOString(),
          endAt: linkedSlot.endAt.toISOString(),
        },
      },
    );
    assert.equal(linkedReservationResponse.status, 201);
    const linkedReservation = linkedReservationResponse.body.data.reservation;
    fixture.reservations.push(linkedReservation.id);
    assert.equal(linkedReservation.hourlyRateSnapshot, '175');
    assert.equal(
      new Prisma.Decimal(linkedReservation.estimatedCost).toFixed(2),
      '131.25',
    );
    await prisma.station.update({
      where: { id: linkedStation.id },
      data: { hourlyRateOverride: '400.00' },
    });
    const linkedStart = await request(baseUrl, '/api/sessions', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: linkedStation.id,
        reservationId: linkedReservation.id,
        estimatedEndAt: futureDate(60).toISOString(),
      },
    });
    assert.equal(linkedStart.status, 201);
    const linkedSession = linkedStart.body.data.session;
    fixture.sessions.push(linkedSession.id);
    assert.equal(linkedSession.reservationId, linkedReservation.id);
    assert.equal(linkedSession.appliedHourlyRate, '175');
    assert.equal(
      (await prisma.reservation.findUnique({ where: { id: linkedReservation.id } })).status,
      'CONFIRMED',
    );

    const legacySlot = futureSlot(240);
    const legacyReservation = await prisma.reservation.create({
      data: {
        stationId: alternateStation.id,
        customerId: customerTwo.id,
        createdById: employee.id,
        startAt: legacySlot.startAt,
        endAt: legacySlot.endAt,
        status: 'CONFIRMED',
      },
    });
    fixture.reservations.push(legacyReservation.id);
    const legacyReservationStart = await request(baseUrl, '/api/sessions', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: alternateStation.id,
        reservationId: legacyReservation.id,
        estimatedEndAt: futureDate(60).toISOString(),
      },
    });
    assert.equal(legacyReservationStart.status, 409);

    const invalidReservation = await request(baseUrl, '/api/sessions', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: alternateStation.id,
        reservationId: 'missing-reservation',
        estimatedEndAt: futureDate(60).toISOString(),
      },
    });
    assert.equal(invalidReservation.status, 404);

    const duplicateReservationLink = await prisma.gamingSession
      .create({
        data: {
          stationId: alternateStation.id,
          reservationId: linkedReservation.id,
          startedById: employee.id,
          startAt: new Date(),
          estimatedEndAt: futureDate(30),
          appliedHourlyRate: '120.00',
          status: 'ACTIVE',
        },
      })
      .then(
        () => null,
        (error) => error,
      );
    assert.equal(duplicateReservationLink?.code, 'P2002');

    await new Promise((resolve) => setTimeout(resolve, 5));
    const linkedComplete = await request(
      baseUrl,
      `/api/sessions/${linkedSession.id}/complete`,
      { method: 'POST', token: ownerToken },
    );
    assert.equal(linkedComplete.status, 200);
    assert.equal(
      (await prisma.reservation.findUnique({ where: { id: linkedReservation.id } })).status,
      'COMPLETED',
    );
    assert.ok(
      await prisma.gamingSession.findUnique({ where: { id: linkedSession.id } }),
    );
    const protectedReservationDelete = await prisma.reservation
      .delete({ where: { id: linkedReservation.id } })
      .then(
        () => null,
        (error) => error,
      );
    assert.equal(protectedReservationDelete?.code, 'P2003');

    const estimateSessionStart = await request(baseUrl, '/api/sessions', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: estimateStation.id,
        customerId: customerOne.id,
        estimatedEndAt: futureDate(30).toISOString(),
      },
    });
    assert.equal(estimateSessionStart.status, 201);
    const estimateSession = estimateSessionStart.body.data.session;
    fixture.sessions.push(estimateSession.id);

    const reservedSlot = futureSlot(60);
    const futureReservation = await request(baseUrl, '/api/reservations', {
      method: 'POST',
      token: employeeToken,
      body: {
        stationId: estimateStation.id,
        customerId: customerTwo.id,
        startAt: reservedSlot.startAt.toISOString(),
        endAt: reservedSlot.endAt.toISOString(),
      },
    });
    assert.equal(futureReservation.status, 201);
    fixture.reservations.push(futureReservation.body.data.reservation.id);

    const conflictingEstimate = await request(
      baseUrl,
      `/api/sessions/${estimateSession.id}/estimated-end`,
      {
        method: 'PATCH',
        token: employeeToken,
        body: { estimatedEndAt: futureDate(100).toISOString() },
      },
    );
    assert.equal(conflictingEstimate.status, 409);
    assert.equal(
      (
        await prisma.reservation.findUnique({
          where: { id: futureReservation.body.data.reservation.id },
        })
      ).status,
      'CONFIRMED',
    );
    await new Promise((resolve) => setTimeout(resolve, 5));
    const estimateCompleted = await request(
      baseUrl,
      `/api/sessions/${estimateSession.id}/complete`,
      { method: 'POST', token: employeeToken },
    );
    assert.equal(estimateCompleted.status, 200);
    assert.equal(
      (
        await prisma.reservation.findUnique({
          where: { id: futureReservation.body.data.reservation.id },
        })
      ).status,
      'CONFIRMED',
    );

    const concurrentResults = await Promise.all(
      [customerOne, customerTwo].map((customer) =>
        request(baseUrl, '/api/sessions', {
          method: 'POST',
          token: employeeToken,
          body: {
            stationId: concurrentStation.id,
            customerId: customer.id,
            estimatedEndAt: futureDate(120).toISOString(),
          },
        }),
      ),
    );
    assert.deepEqual(
      concurrentResults.map(({ status }) => status).sort(),
      [201, 409],
    );
    const concurrentSuccess = concurrentResults.find(({ status }) => status === 201);
    fixture.sessions.push(concurrentSuccess.body.data.session.id);
    const duplicateActiveAtDatabase = await prisma.gamingSession
      .create({
        data: {
          stationId: concurrentStation.id,
          customerId: customerTwo.id,
          startedById: employee.id,
          startAt: new Date(),
          estimatedEndAt: futureDate(60),
          appliedHourlyRate: '120.00',
          status: 'ACTIVE',
        },
      })
      .then(
        () => null,
        (error) => error,
      );
    assert.equal(duplicateActiveAtDatabase?.code, 'P2002');

    const raceSlot = futureSlot(60);
    const sessionReservationRace = await Promise.all([
      request(baseUrl, '/api/sessions', {
        method: 'POST',
        token: employeeToken,
        body: {
          stationId: reservationRaceStation.id,
          customerId: customerOne.id,
          estimatedEndAt: futureDate(120).toISOString(),
        },
      }),
      request(baseUrl, '/api/reservations', {
        method: 'POST',
        token: employeeToken,
        body: {
          stationId: reservationRaceStation.id,
          customerId: customerTwo.id,
          startAt: raceSlot.startAt.toISOString(),
          endAt: raceSlot.endAt.toISOString(),
        },
      }),
    ]);
    assert.deepEqual(
      sessionReservationRace.map(({ status }) => status).sort(),
      [201, 409],
    );
    if (sessionReservationRace[0].status === 201) {
      fixture.sessions.push(sessionReservationRace[0].body.data.session.id);
    }
    if (sessionReservationRace[1].status === 201) {
      fixture.reservations.push(
        sessionReservationRace[1].body.data.reservation.id,
      );
    }

    const history = await request(baseUrl, '/api/sessions/history', {
      token: ownerToken,
    });
    assert.equal(history.status, 200);
    assert.ok(history.body.data.sessions.some(({ id }) => id === snapshotSession.id));
    assert.ok(history.body.data.sessions.some(({ id }) => id === linkedSession.id));
    assert.ok(history.body.data.sessions.some(({ id }) => id === guestSession.id));
  } finally {
    if (server?.listening) {
      server.close();
      await once(server, 'close');
    }
    if (fixture.sessions.length) {
      await prisma.gamingSession.deleteMany({
        where: { id: { in: fixture.sessions } },
      });
    }
    if (fixture.reservations.length) {
      await prisma.reservation.deleteMany({
        where: { id: { in: fixture.reservations } },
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
