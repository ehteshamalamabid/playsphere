import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { test } from 'node:test';
import { createAuthenticate } from '../src/app/middleware/authenticate.js';
import { errorHandler, notFoundHandler } from '../src/app/middleware/errorHandler.js';
import { createAuthRouter } from '../src/app/modules/auth/auth.route.js';
import { createAuthService } from '../src/app/modules/auth/auth.services.js';
import { createUserRouter } from '../src/app/modules/user/user.route.js';
import { createUserService } from '../src/app/modules/user/user.services.js';
import { signAccessToken } from '../src/app/utils/jwt.js';
import { verifyPassword } from '../src/app/utils/password.js';

function createMemoryPrisma() {
  const users = [];
  let nextId = 1;

  function findBy(where) {
    return users.find((user) =>
      Object.entries(where).every(([key, value]) => user[key] === value),
    );
  }

  return {
    users,
    user: {
      async create({ data }) {
        if (findBy({ email: data.email })) {
          const error = new Error('Unique constraint failed');
          error.code = 'P2002';
          error.meta = { target: ['email'] };
          throw error;
        }
        const user = {
          id: `user-${nextId++}`,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
          deactivatedAt: null,
        };
        users.push(user);
        return user;
      },
      async findUnique({ where }) {
        return findBy(where) ?? null;
      },
      async findFirst({ where }) {
        return findBy(where) ?? null;
      },
      async findMany({ where }) {
        return users.filter((user) =>
          Object.entries(where).every(([key, value]) => user[key] === value),
        );
      },
      async update({ where, data }) {
        const user = findBy(where);
        if (!user) throw new Error('Record not found');
        if (data.email && users.some((item) => item.email === data.email && item !== user)) {
          const error = new Error('Unique constraint failed');
          error.code = 'P2002';
          error.meta = { target: ['email'] };
          throw error;
        }
        Object.assign(user, data, { updatedAt: new Date() });
        return user;
      },
    },
  };
}

async function request(baseUrl, path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json() };
}

test('authentication, protected routes, roles, and employee lifecycle', async () => {
  process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';

  const prisma = createMemoryPrisma();
  const owner = await prisma.user.create({
    data: {
      name: 'Owner',
      email: 'owner@example.test',
      passwordHash: 'not-used-in-this-test',
      role: 'OWNER',
      status: 'ACTIVE',
    },
  });

  const app = express();
  app.use(express.json());
  app.use('/api/auth', createAuthRouter(createAuthService(prisma)));
  app.use(
    '/api/users',
    createUserRouter(createUserService(prisma), createAuthenticate(prisma)),
  );
  app.use(notFoundHandler);
  app.use(errorHandler);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const jwtSecret = process.env.JWT_SECRET;
    delete process.env.JWT_SECRET;
    const missingSecret = await request(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'No Secret',
        email: 'no-secret@example.test',
        password: 'secure-password-1',
      },
    });
    process.env.JWT_SECRET = jwtSecret;
    assert.equal(missingSecret.status, 500);
    assert.equal(prisma.users.some((user) => user.email === 'no-secret@example.test'), false);

    const publicRoleAttempt = await request(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Attempt',
        email: 'attempt@example.test',
        password: 'secure-password-1',
        role: 'OWNER',
      },
    });
    assert.equal(publicRoleAttempt.status, 400);
    assert.equal(
      publicRoleAttempt.body.message,
      'Public registration cannot assign a user role',
    );

    const employeeRoleAttempt = await request(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Attempt',
        email: 'employee-role-attempt@example.test',
        password: 'secure-password-1',
        role: 'EMPLOYEE',
      },
    });
    assert.equal(employeeRoleAttempt.status, 400);

    const invalidRegistrationBodies = [
      { name: '', email: 'invalid@example.test', password: 'secure-password-1' },
      { name: 'Valid Name', email: 'invalid-email', password: 'secure-password-1' },
      { name: 'Valid Name', email: 'valid@example.test', password: 'short' },
      {
        name: 'x'.repeat(101),
        email: 'valid@example.test',
        password: 'secure-password-1',
      },
      {
        name: 'Valid Name',
        email: 'valid@example.test',
        password: 'x'.repeat(73),
      },
    ];
    for (const body of invalidRegistrationBodies) {
      const invalidRegistration = await request(baseUrl, '/api/auth/register', {
        method: 'POST',
        body,
      });
      assert.equal(invalidRegistration.status, 400);
    }

    const registration = await request(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Customer One',
        email: 'Customer@Example.test',
        password: 'secure-password-1',
      },
    });
    assert.equal(registration.status, 201);
    assert.equal(registration.body.data.user.role, 'CUSTOMER');
    assert.equal('passwordHash' in registration.body.data.user, false);

    const storedCustomer = prisma.users.find((user) => user.email === 'customer@example.test');
    assert.notEqual(storedCustomer.passwordHash, 'secure-password-1');
    assert.equal(await verifyPassword('secure-password-1', storedCustomer.passwordHash), true);

    const duplicateRegistration = await request(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Duplicate Customer',
        email: ' CUSTOMER@EXAMPLE.TEST ',
        password: 'secure-password-2',
      },
    });
    assert.equal(duplicateRegistration.status, 409);
    assert.equal(
      duplicateRegistration.body.message,
      'An account with this email already exists',
    );
    assert.equal(
      prisma.users.filter((user) => user.email === 'customer@example.test').length,
      1,
    );

    const login = await request(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'customer@example.test', password: 'secure-password-1' },
    });
    assert.equal(login.status, 200);
    assert.equal('passwordHash' in login.body.data.user, false);

    const wrongPassword = await request(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'customer@example.test', password: 'incorrect-password' },
    });
    assert.equal(wrongPassword.status, 401);

    assert.equal((await request(baseUrl, '/api/users/me')).status, 401);
    assert.equal(
      (await request(baseUrl, '/api/users/me', { token: 'not-a-valid-token' })).status,
      401,
    );

    const profile = await request(baseUrl, '/api/users/me', {
      token: login.body.data.token,
    });
    assert.equal(profile.status, 200);
    assert.equal(profile.body.data.user.id, registration.body.data.user.id);

    const accountUpdate = await request(baseUrl, '/api/users/me', {
      method: 'PATCH',
      token: login.body.data.token,
      body: {
        name: 'Customer Updated',
        currentPassword: 'secure-password-1',
        password: 'secure-password-2',
      },
    });
    assert.equal(accountUpdate.status, 200);
    assert.equal(accountUpdate.body.data.user.name, 'Customer Updated');
    assert.equal(
      (
        await request(baseUrl, '/api/auth/login', {
          method: 'POST',
          body: { email: 'customer@example.test', password: 'secure-password-2' },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await request(baseUrl, '/api/auth/login', {
          method: 'POST',
          body: { email: 'customer@example.test', password: 'secure-password-1' },
        })
      ).status,
      401,
    );

    const customerEmployeeAccess = await request(baseUrl, '/api/users/employees', {
      token: login.body.data.token,
    });
    assert.equal(customerEmployeeAccess.status, 403);

    const secondCustomerRegistration = await request(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Customer Two',
        email: 'customer-two@example.test',
        password: 'secure-password-3',
      },
    });
    const otherCustomer = await request(
      baseUrl,
      `/api/users/${secondCustomerRegistration.body.data.user.id}`,
      { token: login.body.data.token },
    );
    assert.equal(otherCustomer.status, 404);

    const ownerToken = signAccessToken(owner);
    const employeeCreation = await request(baseUrl, '/api/users/employees', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Employee One',
        email: 'employee@example.test',
        password: 'employee-password-1',
      },
    });
    assert.equal(employeeCreation.status, 201);
    assert.equal(employeeCreation.body.data.user.role, 'EMPLOYEE');
    assert.equal('passwordHash' in employeeCreation.body.data.user, false);

    const employee = prisma.users.find((user) => user.email === 'employee@example.test');
    const employeeToken = signAccessToken(employee);
    const invalidEmployeeCreation = await request(baseUrl, '/api/users/employees', {
      method: 'POST',
      token: ownerToken,
      body: { name: '', email: 'not-an-email', password: 'short' },
    });
    assert.equal(invalidEmployeeCreation.status, 400);

    const duplicateEmployeeCreation = await request(baseUrl, '/api/users/employees', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Duplicate Employee',
        email: 'EMPLOYEE@example.test',
        password: 'employee-password-2',
      },
    });
    assert.equal(duplicateEmployeeCreation.status, 409);

    const elevatedRoleAttempt = await request(baseUrl, '/api/users/employees', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Role Attempt',
        email: 'role-attempt@example.test',
        password: 'employee-password-2',
        role: 'OWNER',
      },
    });
    assert.equal(elevatedRoleAttempt.status, 400);

    const employeeCreateAttempt = await request(baseUrl, '/api/users/employees', {
      method: 'POST',
      token: employeeToken,
      body: {
        name: 'Another Employee',
        email: 'another-employee@example.test',
        password: 'employee-password-2',
      },
    });
    assert.equal(employeeCreateAttempt.status, 403);

    const customerCreateAttempt = await request(baseUrl, '/api/users/employees', {
      method: 'POST',
      token: login.body.data.token,
      body: {
        name: 'Another Employee',
        email: 'another-employee@example.test',
        password: 'employee-password-2',
      },
    });
    assert.equal(customerCreateAttempt.status, 403);

    const ownerEmployeeList = await request(baseUrl, '/api/users/employees', {
      token: ownerToken,
    });
    assert.equal(ownerEmployeeList.status, 200);
    assert.deepEqual(
      ownerEmployeeList.body.data.employees.map((user) => user.role),
      ['EMPLOYEE'],
    );
    assert.equal('passwordHash' in ownerEmployeeList.body.data.employees[0], false);

    const employeeUpdate = await request(
      baseUrl,
      `/api/users/employees/${employee.id}`,
      {
        method: 'PATCH',
        token: ownerToken,
        body: { name: 'Updated Employee' },
      },
    );
    assert.equal(employeeUpdate.status, 200);
    assert.equal(employeeUpdate.body.data.user.name, 'Updated Employee');

    const deactivation = await request(
      baseUrl,
      `/api/users/employees/${employee.id}/status`,
      {
        method: 'PATCH',
        token: ownerToken,
        body: { status: 'INACTIVE' },
      },
    );
    assert.equal(deactivation.status, 200);
    assert.equal(deactivation.body.data.user.status, 'INACTIVE');
    assert.equal(
      (await request(baseUrl, '/api/users/me', { token: employeeToken })).status,
      401,
    );
  } finally {
    server.close();
    await once(server, 'close');
  }
});
