import assert from 'node:assert/strict';
import { test } from 'node:test';
import { errorHandler } from '../src/app/middleware/errorHandler.js';
import { requestId } from '../src/app/middleware/requestId.js';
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
  const originalError = console.error;
  console.error = () => {};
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

  try {
    errorHandler(
      { code: 'P2010', meta: { code: '40P01' }, message: 'sensitive SQL details' },
      { id: 'test-request', method: 'POST', path: '/api/payments' },
      response,
      (error) => {
        throw error;
      },
    );
  } finally {
    console.error = originalError;
  }

  assert.equal(responseStatus, 409);
  assert.equal(responseBody.message, 'A conflicting operation was processed; retry the request');
  assert.equal(responseBody.message.includes('sensitive'), false);
});

test('server errors log safe Prisma metadata with request context and return a generic message', () => {
  let responseStatus;
  let responseBody;
  let logged;
  const originalError = console.error;
  console.error = (...args) => { logged = args; };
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

  try {
    errorHandler(
      {
        name: 'PrismaClientKnownRequestError',
        code: 'P2028',
        message: 'do not log this message',
        meta: {
          error: 'Transaction failed DATABASE_URL=postgresql://db-user:db-pass/db token=private-token',
          modelName: 'Payment',
        },
      },
      {
        id: 'request-123',
        method: 'GET',
        path: '/api/sessions/completed',
      },
      response,
      (error) => { throw error; },
    );
  } finally {
    console.error = originalError;
  }

  const logText = JSON.stringify(logged);
  assert.equal(responseStatus, 500);
  assert.equal(responseBody.message, 'An unexpected server error occurred');
  assert.match(logText, /P2028/);
  assert.match(logText, /Payment/);
  assert.match(logText, /\/api\/sessions\/completed/);
  assert.match(logText, /request-123/);
  assert.doesNotMatch(logText, /db-pass|private-token|db-user|do not log/);
  assert.match(logText, /DATABASE_URL=\[redacted\]/);
  assert.match(logText, /token=\[redacted\]/);
});

test('request IDs accept safe upstream values and replace invalid values', () => {
  let responseId;
  let nextCalled = false;
  const request = { get: () => 'trace-123.abc' };
  requestId(request, { setHeader: (_name, value) => { responseId = value; } }, () => {
    nextCalled = true;
  });
  assert.equal(request.id, 'trace-123.abc');
  assert.equal(responseId, 'trace-123.abc');
  assert.equal(nextCalled, true);

  const invalidRequest = { get: () => 'bad\r\nX-Injected: yes' };
  requestId(invalidRequest, { setHeader: (_name, value) => { responseId = value; } }, () => {});
  assert.match(invalidRequest.id, /^[0-9a-f-]{36}$/);
  assert.equal(responseId, invalidRequest.id);
});

test('mapped database conflicts are diagnosed without exposing database details', () => {
  let responseBody;
  let logged;
  const originalError = console.error;
  console.error = (...args) => { logged = args; };
  const response = {
    headersSent: false,
    status() {
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    },
  };
  try {
    errorHandler(
      {
        name: 'PrismaClientKnownRequestError',
        code: 'P2002',
        message: 'Unique constraint failed for private@example.test',
        meta: { error: 'Duplicate value for private@example.test', modelName: 'Payment' },
      },
      { id: 'request-456', method: 'POST', path: '/api/payments' },
      response,
      (error) => { throw error; },
    );
  } finally {
    console.error = originalError;
  }

  assert.equal(responseBody.message, 'A database operation could not be completed');
  assert.doesNotMatch(JSON.stringify(responseBody), /private@example\.test/);
  assert.doesNotMatch(JSON.stringify(logged), /private@example\.test/);
  assert.match(JSON.stringify(logged), /P2002/);
  assert.match(JSON.stringify(logged), /request-456/);
});
