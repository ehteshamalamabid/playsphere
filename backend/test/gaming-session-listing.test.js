import assert from 'node:assert/strict';
import test from 'node:test';
import { createGamingSessionService } from '../src/app/modules/gamingSession/gamingSession.services.js';

test('completed-session listing filters and paginates at the database and includes payment balances', async () => {
  const guestSession = {
    id: 'session-completed',
    status: 'COMPLETED',
    appliedHourlyRate: null,
    guestName: 'Walk-in Guest',
    guestContact: '+8801712345678',
  };
  const registeredSession = {
    id: 'session-registered',
    status: 'COMPLETED',
    appliedHourlyRate: null,
    customerId: 'customer-1',
    customer: { id: 'customer-1', name: 'Registered Customer' },
  };
  const sessions = [guestSession, registeredSession];
  let findQuery;
  let countQuery;
  let balanceRequest;
  const actor = { id: 'employee-1', role: 'EMPLOYEE' };
  const service = createGamingSessionService({
    gamingSession: {
      async findMany(query) {
        findQuery = query;
        return sessions;
      },
      async count(query) {
        countQuery = query;
        return 21;
      },
    },
  }, {
    async getSessionBalanceSummaries(requestActor, sessions) {
      balanceRequest = { requestActor, sessions };
      return {
        [guestSession.id]: { amountPaid: '15.00', outstanding: '5.00' },
        [registeredSession.id]: { amountPaid: '20.00', outstanding: '0.00' },
      };
    },
  });

  const result = await service.listCompletedSessions(actor, {
    where: { guestName: { contains: 'Alex', mode: 'insensitive' } },
    page: 2,
    pageSize: 20,
  });

  assert.deepEqual(findQuery.where, {
    guestName: { contains: 'Alex', mode: 'insensitive' },
    status: 'COMPLETED',
  });
  assert.deepEqual(countQuery.where, findQuery.where);
  assert.equal(findQuery.skip, 20);
  assert.equal(findQuery.take, 20);
  assert.equal(balanceRequest.requestActor, actor);
  assert.deepEqual(balanceRequest.sessions, sessions);
  assert.equal(result.sessions[0].paymentBalance.outstanding, '5.00');
  assert.equal(result.sessions[0].guestName, 'Walk-in Guest');
  assert.equal(result.sessions[0].guestContact, '+8801712345678');
  assert.equal(result.sessions[1].customerId, 'customer-1');
  assert.equal(result.sessions[1].customer.name, 'Registered Customer');
  assert.equal(result.sessions[1].paymentBalance.outstanding, '0.00');
  assert.deepEqual(result.pagination, {
    page: 2,
    pageSize: 20,
    total: 21,
    totalPages: 2,
  });
});

test('session history applies an optional bounded dashboard limit outside its filters', async () => {
  let findQuery;
  const service = createGamingSessionService({
    gamingSession: {
      async findMany(query) {
        findQuery = query;
        return [];
      },
    },
  });

  assert.deepEqual(
    await service.listSessionHistory({ stationId: 'station-1', limit: 5 }),
    [],
  );
  assert.deepEqual(findQuery.where, {
    stationId: 'station-1',
    status: 'COMPLETED',
  });
  assert.equal(findQuery.take, 5);
});
