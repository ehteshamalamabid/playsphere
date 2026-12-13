import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import { errorHandler, notFoundHandler } from '../src/app/middleware/errorHandler.js';
import { createCustomerLookupRouter } from '../src/app/modules/customerLookup/customerLookup.route.js';
import { createCustomerLookupService } from '../src/app/modules/customerLookup/customerLookup.service.js';
import { validateCustomerSearch } from '../src/app/modules/customerLookup/customerLookup.validations.js';
import { contactNumberSearchTerms, normalizeContactNumber } from '../src/app/lib/contactNumber.js';

const employee = { id: 'employee-1', role: 'EMPLOYEE' };

test('customer search validates bounded terms and normalizes Bangladesh phone formats', () => {
  assert.equal(normalizeContactNumber('+880 1712-345678'), '8801712345678');
  assert.equal(normalizeContactNumber('01712 345 678'), '8801712345678');
  assert.equal(normalizeContactNumber('1712 345 678'), '8801712345678');
  assert.equal(normalizeContactNumber('00880 1712 345678'), '8801712345678');
  assert.deepEqual(contactNumberSearchTerms('1712345678'), [
    '1712345678',
    '8801712345678',
    '01712345678',
  ]);
  assert.deepEqual(validateCustomerSearch({ q: ' Alice@Example.com ' }), {
    value: 'Alice@Example.com',
    digits: '',
    type: 'all',
  });
  assert.throws(() => validateCustomerSearch({ q: 'x' }), { statusCode: 400 });
  assert.throws(() => validateCustomerSearch({ q: 'alice', limit: '1000' }), { statusCode: 400 });
});

test('registered-customer search matches email case-insensitively and phone formats', async () => {
  let userWhere;
  const service = createCustomerLookupService({
    user: {
      async findMany({ where }) {
        userWhere = where;
        return [{
          id: 'customer-1',
          name: 'Alice Example',
          email: 'alice@example.com',
          contactNumber: '8801712345678',
          status: 'ACTIVE',
        }];
      },
    },
    reservation: { async findMany() { return []; } },
    gamingSession: { async findMany() { return []; } },
  });

  const emailResults = await service.search(
    validateCustomerSearch({ q: 'ALICE@EXAMPLE.COM', type: 'registered' }),
    employee,
  );
  assert.equal(emailResults[0].email, 'alice@example.com');
  assert.equal(userWhere.OR[0].email.mode, 'insensitive');
  assert.deepEqual(emailResults[0].eligibleReservations, []);
  assert.deepEqual(emailResults[0].relevantSessions, []);

  await service.search(
    validateCustomerSearch({ q: '+880 1712-345678', type: 'registered' }),
    employee,
  );
  assert.ok(userWhere.OR.some(({ contactNumber }) => (
    contactNumber?.contains === '8801712345678'
  )));

  await service.search(
    validateCustomerSearch({ q: '1712345678', type: 'registered' }),
    employee,
  );
  assert.deepEqual(userWhere.OR.slice(1).map(({ contactNumber }) => contactNumber.contains), [
    '8801712345678',
    '1712345678',
    '01712345678',
  ]);
});

test('guest search returns eligible reservations and active/completed sessions by name or normalized phone', async () => {
  let guestWhere;
  const upcomingReservation = {
    id: 'reservation-1',
    guestName: 'Guest One',
    guestContact: '+8801712345678',
    guestContactNormalized: '8801712345678',
    customerId: null,
    stationId: 'station-1',
    startAt: new Date(Date.now() + 60_000),
    endAt: new Date(Date.now() + 3_600_000),
    estimatedCost: '500.00',
    categoryNameSnapshot: 'Console',
    status: 'CONFIRMED',
    createdAt: new Date(),
    session: null,
    station: { stationNumber: 'A1', category: { name: 'Console' } },
  };
  const service = createCustomerLookupService({
    user: { async findMany() { return []; } },
    reservation: {
      async findMany({ where }) {
        guestWhere = where;
        return [
          upcomingReservation,
          {
            ...upcomingReservation,
            id: 'reservation-cancelled',
            status: 'CANCELLED',
          },
          {
            ...upcomingReservation,
            id: 'reservation-2',
            guestName: 'Guest Two',
            guestContact: '01712345679',
            guestContactNormalized: '8801712345679',
          },
        ];
      },
    },
    reservationHold: {
      async findMany() {
        return [{
          id: 'hold-1',
          guestName: 'Guest One',
          guestContact: '01712345678',
          guestContactNormalized: '8801712345678',
          createdAt: new Date(),
        }];
      },
    },
    gamingSession: {
      async findMany() {
        return [{
          id: 'session-1',
          guestName: 'Guest One',
          guestContact: '01712345678',
          guestContactNormalized: '8801712345678',
          stationId: 'station-1',
          startAt: new Date(Date.now() - 3_600_000),
          endAt: new Date(),
          totalCharge: '300.00',
          status: 'COMPLETED',
          categoryNameSnapshot: 'Console',
          station: { stationNumber: 'A1', category: { name: 'Console' } },
        }];
      },
    },
  });

  const results = await service.search(
    validateCustomerSearch({ q: '01712-345678', type: 'guest' }),
    employee,
  );
  const guestOne = results.find((result) => result.name === 'Guest One');
  assert.deepEqual(guestWhere.OR[0].guestName, {
    contains: '01712-345678',
    mode: 'insensitive',
  });
  assert.ok(guestWhere.OR.some(({ guestContactNormalized }) => (
    guestContactNormalized?.contains === '8801712345678'
  )));
  assert.equal(results.length, 2);
  assert.deepEqual(guestOne.reservationIds, [
    'reservation-1',
    'reservation-cancelled',
  ]);
  assert.deepEqual(guestOne.holdIds, ['hold-1']);
  assert.deepEqual(guestOne.sessionIds, ['session-1']);
  assert.equal(guestOne.eligibleReservations[0].station.stationNumber, 'A1');
  assert.equal(guestOne.relevantSessions[0].status, 'COMPLETED');
  assert.equal(guestOne.eligibleReservations.some(({ status }) => status !== 'CONFIRMED'), false);

  const noMatches = createCustomerLookupService({
    user: { async findMany() { return []; } },
    reservation: { async findMany() { return []; } },
    reservationHold: { async findMany() { return []; } },
    gamingSession: { async findMany() { return []; } },
  });
  assert.deepEqual(
    await noMatches.search(validateCustomerSearch({ q: 'nobody', type: 'guest' }), employee),
    [],
  );
});

test('customer search service and endpoint reject non-staff access', async () => {
  const service = createCustomerLookupService({
    user: { async findMany() { return []; } },
  });
  await assert.rejects(
    service.search(validateCustomerSearch({ q: 'alice' }), { id: 'customer-1', role: 'CUSTOMER' }),
    { statusCode: 403 },
  );

  const app = express();
  const authentication = (req, res, next) => {
    const roleByToken = {
      owner: 'OWNER',
      employee: 'EMPLOYEE',
      customer: 'CUSTOMER',
    };
    const role = roleByToken[req.get('authorization')];
    if (role) req.user = { id: `${role.toLowerCase()}-1`, role };
    next();
  };
  app.use('/api/customers', createCustomerLookupRouter({
    async search(query, actor) {
      assert.equal(query.value, 'alice');
      return actor.role === 'OWNER' ? [{ id: 'customer-1' }] : [];
    },
  }, authentication));
  app.use(notFoundHandler);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/customers/search?q=alice`;

  try {
    assert.equal((await fetch(baseUrl)).status, 401);
    assert.equal((await fetch(baseUrl, { headers: { authorization: 'customer' } })).status, 403);
    assert.equal((await fetch(baseUrl, { headers: { authorization: 'employee' } })).status, 200);
    const ownerResponse = await fetch(baseUrl, { headers: { authorization: 'owner' } });
    assert.equal(ownerResponse.status, 200);
    assert.deepEqual((await ownerResponse.json()).data.customers, [{ id: 'customer-1' }]);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
