import assert from 'node:assert/strict';
import test from 'node:test';
import { createGamingSessionService } from '../src/app/modules/gamingSession/gamingSession.services.js';

test('completed-session listing filters and paginates at the database and includes payment balances', async () => {
  const session = {
    id: 'session-completed',
    status: 'COMPLETED',
    appliedHourlyRate: null,
  };
  let findQuery;
  let countQuery;
  let balanceRequest;
  const actor = { id: 'employee-1', role: 'EMPLOYEE' };
  const service = createGamingSessionService({
    gamingSession: {
      async findMany(query) {
        findQuery = query;
        return [session];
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
        [session.id]: { amountPaid: '15.00', outstanding: '5.00' },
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
  assert.deepEqual(balanceRequest.sessions, [session]);
  assert.equal(result.sessions[0].paymentBalance.outstanding, '5.00');
  assert.deepEqual(result.pagination, {
    page: 2,
    pageSize: 20,
    total: 21,
    totalPages: 2,
  });
});
