import assert from 'node:assert/strict';
import { test } from 'node:test';
import { errorHandler } from '../src/app/middleware/errorHandler.js';
import { isTransactionConflict } from '../src/app/utils/transactionErrors.js';

test('transaction conflicts recognize Prisma and PostgreSQL errors', () => {
  assert.equal(isTransactionConflict({ code: 'P2034' }), true);
  assert.equal(isTransactionConflict({ code: 'P2010', meta: { code: '40P01' } }), true);
  assert.equal(
    isTransactionConflict({ cause: { code: '40001' } }),
    true,
  );
  assert.equal(isTransactionConflict({ code: 'P2002' }), false);
});

test('PostgreSQL transaction errors return a safe retryable conflict response', () => {
  let responseStatus;
  let responseBody;
  const response = {
    headersSent: false,
    status(status) {
      responseStatus = status;
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    },
  };

  errorHandler(
    { code: 'P2010', meta: { code: '40P01' }, message: 'sensitive SQL details' },
    {},
    response,
    (error) => {
      throw error;
    },
  );

  assert.equal(responseStatus, 409);
  assert.equal(responseBody.message, 'A conflicting operation was processed; retry the request');
  assert.equal(responseBody.message.includes('sensitive'), false);
});
