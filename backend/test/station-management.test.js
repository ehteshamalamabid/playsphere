import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { Prisma } from '@prisma/client';
import { test } from 'node:test';
import { createAuthenticate } from '../src/app/middleware/authenticate.js';
import { errorHandler, notFoundHandler } from '../src/app/middleware/errorHandler.js';
import { createStationCategoryRouter } from '../src/app/modules/stationCategory/stationCategory.route.js';
import { createStationCategoryService } from '../src/app/modules/stationCategory/stationCategory.services.js';
import { createStationRouter } from '../src/app/modules/station/station.route.js';
import { createStationService } from '../src/app/modules/station/station.services.js';
import { signAccessToken } from '../src/app/utils/jwt.js';

function createMemoryPrisma() {
  const users = [
    { id: 'owner-1', role: 'OWNER', status: 'ACTIVE' },
    { id: 'employee-1', role: 'EMPLOYEE', status: 'ACTIVE' },
    { id: 'customer-1', role: 'CUSTOMER', status: 'ACTIVE' },
  ];
  const categories = [];
  const stations = [];
  const reservations = [];
  const sessions = [];
  let nextCategoryId = 1;
  let nextStationId = 1;

  function matches(record, where) {
    return Object.entries(where ?? {}).every(([key, value]) => record[key] === value);
  }

  function stationWithCategory(station) {
    const category = categories.find(({ id }) => id === station.categoryId);
    return { ...station, category };
  }

  return {
    users,
    categories,
    stations,
    reservations,
    sessions,
    user: {
      async findUnique({ where }) {
        return users.find((user) => matches(user, where)) ?? null;
      },
    },
    stationCategory: {
      async create({ data }) {
        const category = {
          id: `category-${nextCategoryId++}`,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        categories.push(category);
        return category;
      },
      async findMany({ where }) {
        return categories.filter((category) => matches(category, where));
      },
      async findUnique({ where }) {
        return categories.find((category) => matches(category, where)) ?? null;
      },
      async update({ where, data }) {
        const category = categories.find((item) => matches(item, where));
        if (!category) throw new Error('Category not found');
        Object.assign(category, data, { updatedAt: new Date() });
        return category;
      },
    },
    station: {
      async create({ data }) {
        if (stations.some((station) => station.stationNumber === data.stationNumber)) {
          const error = new Error('Unique constraint failed');
          error.code = 'P2002';
          error.meta = { target: ['stationNumber'] };
          throw error;
        }
        const station = {
          id: `station-${nextStationId++}`,
          status: 'AVAILABLE',
          deactivatedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        stations.push(station);
        return stationWithCategory(station);
      },
      async findMany({ where }) {
        return stations
          .filter((station) => matches(station, where))
          .map(stationWithCategory);
      },
      async findUnique({ where }) {
        const station = stations.find((item) => matches(item, where));
        return station ? stationWithCategory(station) : null;
      },
      async update({ where, data }) {
        const station = stations.find((item) => matches(item, where));
        if (!station) throw new Error('Station not found');
        if (
          data.stationNumber &&
          stations.some(
            (item) => item.stationNumber === data.stationNumber && item !== station,
          )
        ) {
          const error = new Error('Unique constraint failed');
          error.code = 'P2002';
          error.meta = { target: ['stationNumber'] };
          throw error;
        }
        Object.assign(station, data, { updatedAt: new Date() });
        return stationWithCategory(station);
      },
    },
    gamingSession: {
      async findFirst({ where }) {
        return sessions.find((session) => matches(session, where)) ?? null;
      },
    },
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

test('category and station management validates input, authorization, status and history', async () => {
  process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';
  const prisma = createMemoryPrisma();
  const app = express();
  app.use(express.json());
  const authenticate = createAuthenticate(prisma);
  app.use(
    '/api/categories',
    createStationCategoryRouter(
      createStationCategoryService(prisma),
      authenticate,
    ),
  );
  app.use('/api/stations', createStationRouter(createStationService(prisma), authenticate));
  app.use(notFoundHandler);
  app.use(errorHandler);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const ownerToken = signAccessToken(prisma.users[0]);
  const employeeToken = signAccessToken(prisma.users[1]);
  const customerToken = signAccessToken(prisma.users[2]);

  try {
    assert.equal((await request(baseUrl, '/api/categories')).status, 401);

    const customerWrite = await request(baseUrl, '/api/categories', {
      method: 'POST',
      token: customerToken,
      body: { name: 'Standard PC', baseHourlyRate: '10.00' },
    });
    assert.equal(customerWrite.status, 403);

    const employeeWrite = await request(baseUrl, '/api/stations', {
      method: 'POST',
      token: employeeToken,
      body: { stationNumber: 'PC-01', categoryId: 'missing' },
    });
    assert.equal(employeeWrite.status, 403);

    for (const rate of ['0', '0.00', '-1.00', '1.234', '10000000000.00', 1.5]) {
      const invalidRate = await request(baseUrl, '/api/categories', {
        method: 'POST',
        token: ownerToken,
        body: { name: 'Bad Rate', baseHourlyRate: rate },
      });
      assert.equal(invalidRate.status, 400, `rate ${String(rate)} should be rejected`);
    }

    const invalidName = await request(baseUrl, '/api/categories', {
      method: 'POST',
      token: ownerToken,
      body: { name: '   ', baseHourlyRate: '10.00' },
    });
    assert.equal(invalidName.status, 400);

    const invalidDescription = await request(baseUrl, '/api/categories', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Long description',
        baseHourlyRate: '10.00',
        description: 'x'.repeat(501),
      },
    });
    assert.equal(invalidDescription.status, 400);

    const invalidDescriptionType = await request(baseUrl, '/api/categories', {
      method: 'POST',
      token: ownerToken,
      body: { name: 'Invalid description type', baseHourlyRate: '10.00', description: 12 },
    });
    assert.equal(invalidDescriptionType.status, 400);

    const maximumDescription = 'x'.repeat(500);
    const maximumDescriptionCategory = await request(baseUrl, '/api/categories', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Maximum description',
        baseHourlyRate: '10.00',
        description: maximumDescription,
      },
    });
    assert.equal(maximumDescriptionCategory.status, 201);
    assert.equal(maximumDescriptionCategory.body.data.category.description, maximumDescription);

    const categoryResponse = await request(baseUrl, '/api/categories', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: ' Standard PC ',
        baseHourlyRate: '10.25',
        description: '  A comfortable standard gaming station.  ',
      },
    });
    assert.equal(categoryResponse.status, 201);
    const category = categoryResponse.body.data.category;
    assert.equal(category.name, 'Standard PC');
    assert.equal(category.description, 'A comfortable standard gaming station.');
    assert.equal(category.baseHourlyRate, '10.25');
    assert.ok(prisma.categories[0].baseHourlyRate instanceof Prisma.Decimal);

    const categoryRead = await request(baseUrl, `/api/categories/${category.id}`, {
      token: customerToken,
    });
    assert.equal(categoryRead.status, 200);
    assert.equal(categoryRead.body.data.category.description, category.description);

    const categoryList = await request(baseUrl, '/api/categories', {
      token: employeeToken,
    });
    assert.equal(categoryList.status, 200);
    assert.equal(
      categoryList.body.data.categories.find(({ id }) => id === category.id).description,
      category.description,
    );

    const categoryUpdate = await request(baseUrl, `/api/categories/${category.id}`, {
      method: 'PATCH',
      token: ownerToken,
      body: { baseHourlyRate: '11.00' },
    });
    assert.equal(categoryUpdate.status, 200);
    assert.equal(categoryUpdate.body.data.category.baseHourlyRate, '11');
    assert.ok(prisma.categories[0].baseHourlyRate instanceof Prisma.Decimal);

    const descriptionUpdate = await request(baseUrl, `/api/categories/${category.id}`, {
      method: 'PATCH',
      token: ownerToken,
      body: { description: '  Premium graphics and seating.  ' },
    });
    assert.equal(descriptionUpdate.status, 200);
    assert.equal(
      descriptionUpdate.body.data.category.description,
      'Premium graphics and seating.',
    );

    const descriptionClear = await request(baseUrl, `/api/categories/${category.id}`, {
      method: 'PATCH',
      token: ownerToken,
      body: { description: ' \t ' },
    });
    assert.equal(descriptionClear.status, 200);
    assert.equal(descriptionClear.body.data.category.description, null);

    const tooLongDescriptionUpdate = await request(
      baseUrl,
      `/api/categories/${category.id}`,
      {
        method: 'PATCH',
        token: ownerToken,
        body: { description: 'x'.repeat(501) },
      },
    );
    assert.equal(tooLongDescriptionUpdate.status, 400);

    const missingDescriptionCategory = await request(baseUrl, '/api/categories', {
      method: 'POST',
      token: ownerToken,
      body: { name: 'Legacy category', baseHourlyRate: '8.00' },
    });
    assert.equal(missingDescriptionCategory.status, 201);
    assert.equal(missingDescriptionCategory.body.data.category.description, null);

    const emptyDescriptionCategory = await request(baseUrl, '/api/categories', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Empty description',
        baseHourlyRate: '8.00',
        description: '  ',
      },
    });
    assert.equal(emptyDescriptionCategory.status, 201);
    assert.equal(emptyDescriptionCategory.body.data.category.description, null);

    const addDescriptionToLegacy = await request(
      baseUrl,
      `/api/categories/${missingDescriptionCategory.body.data.category.id}`,
      {
        method: 'PATCH',
        token: ownerToken,
        body: { description: 'Added after category creation' },
      },
    );
    assert.equal(addDescriptionToLegacy.status, 200);
    assert.equal(
      addDescriptionToLegacy.body.data.category.description,
      'Added after category creation',
    );

    const employeeDescriptionUpdate = await request(
      baseUrl,
      `/api/categories/${category.id}`,
      {
        method: 'PATCH',
        token: employeeToken,
        body: { description: 'Not allowed' },
      },
    );
    assert.equal(employeeDescriptionUpdate.status, 403);

    const invalidCategoryUpdate = await request(
      baseUrl,
      `/api/categories/${category.id}`,
      { method: 'PATCH', token: ownerToken, body: { baseHourlyRate: '0.00' } },
    );
    assert.equal(invalidCategoryUpdate.status, 400);

    const stationResponse = await request(baseUrl, '/api/stations', {
      method: 'POST',
      token: ownerToken,
      body: {
        stationNumber: 'PC-01',
        categoryId: category.id,
        hourlyRateOverride: '12.50',
      },
    });
    assert.equal(stationResponse.status, 201);
    const station = stationResponse.body.data.station;
    assert.equal(station.hourlyRateOverride, '12.5');

    const duplicateStation = await request(baseUrl, '/api/stations', {
      method: 'POST',
      token: ownerToken,
      body: { stationNumber: 'PC-01', categoryId: category.id },
    });
    assert.equal(duplicateStation.status, 409);

    const missingCategory = await request(baseUrl, '/api/stations', {
      method: 'POST',
      token: ownerToken,
      body: { stationNumber: 'PC-02', categoryId: 'missing-category' },
    });
    assert.equal(missingCategory.status, 404);

    const invalidCategory = await request(baseUrl, '/api/stations', {
      method: 'POST',
      token: ownerToken,
      body: { stationNumber: 'PC-02', categoryId: category.id, hourlyRateOverride: '0' },
    });
    assert.equal(invalidCategory.status, 400);

    const updateResponse = await request(baseUrl, `/api/stations/${station.id}`, {
      method: 'PATCH',
      token: ownerToken,
      body: { stationNumber: 'PC-01A', hourlyRateOverride: null },
    });
    assert.equal(updateResponse.status, 200);
    assert.equal(updateResponse.body.data.station.stationNumber, 'PC-01A');
    assert.equal(updateResponse.body.data.station.hourlyRateOverride, null);

    const filteredStations = await request(
      baseUrl,
      `/api/stations?categoryId=${category.id}&status=AVAILABLE`,
      { token: customerToken },
    );
    assert.equal(filteredStations.status, 200);
    assert.equal(filteredStations.body.data.stations.length, 1);
    assert.equal(
      (
        await request(baseUrl, '/api/stations?status=UNKNOWN', {
          token: customerToken,
        })
      ).status,
      400,
    );

    const invalidTransition = await request(
      baseUrl,
      `/api/stations/${station.id}/status`,
      { method: 'PATCH', token: ownerToken, body: { status: 'IN_USE' } },
    );
    assert.equal(invalidTransition.status, 409);

    const maintenance = await request(
      baseUrl,
      `/api/stations/${station.id}/status`,
      { method: 'PATCH', token: ownerToken, body: { status: 'MAINTENANCE' } },
    );
    assert.equal(maintenance.status, 200);

    const availableAgain = await request(
      baseUrl,
      `/api/stations/${station.id}/status`,
      { method: 'PATCH', token: ownerToken, body: { status: 'AVAILABLE' } },
    );
    assert.equal(availableAgain.status, 200);

    const stationWithActiveSession = await request(baseUrl, '/api/stations', {
      method: 'POST',
      token: ownerToken,
      body: { stationNumber: 'PC-02', categoryId: category.id },
    });
    const activeStationId = stationWithActiveSession.body.data.station.id;
    prisma.sessions.push({
      id: 'active-session',
      stationId: activeStationId,
      status: 'ACTIVE',
    });
    const blockedStatusChange = await request(
      baseUrl,
      `/api/stations/${activeStationId}/status`,
      { method: 'PATCH', token: ownerToken, body: { status: 'MAINTENANCE' } },
    );
    assert.equal(blockedStatusChange.status, 409);
    assert.equal(prisma.stations.find((item) => item.id === activeStationId).status, 'AVAILABLE');

    prisma.reservations.push({
      id: 'historical-reservation',
      stationId: station.id,
      status: 'COMPLETED',
    });
    prisma.sessions.push({
      id: 'historical-session',
      stationId: station.id,
      status: 'COMPLETED',
    });
    const historyCounts = [prisma.reservations.length, prisma.sessions.length];

    const deactivation = await request(
      baseUrl,
      `/api/stations/${station.id}/status`,
      { method: 'PATCH', token: ownerToken, body: { status: 'INACTIVE' } },
    );
    assert.equal(deactivation.status, 200);
    assert.ok(deactivation.body.data.station.deactivatedAt);
    assert.equal(prisma.reservations.length, historyCounts[0]);
    assert.equal(prisma.sessions.length, historyCounts[1]);

    const categoryDeactivation = await request(
      baseUrl,
      `/api/categories/${category.id}/status`,
      { method: 'PATCH', token: ownerToken, body: { isActive: false } },
    );
    assert.equal(categoryDeactivation.status, 200);
    assert.equal(categoryDeactivation.body.data.category.isActive, false);
    assert.equal(prisma.stations.length, 2);

    const inactiveCategoryAssignment = await request(baseUrl, '/api/stations', {
      method: 'POST',
      token: ownerToken,
      body: { stationNumber: 'PC-03', categoryId: category.id },
    });
    assert.equal(inactiveCategoryAssignment.status, 409);
    assert.equal(prisma.stations.length, 2);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
