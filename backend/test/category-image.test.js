import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createAuthenticate } from '../src/app/middleware/authenticate.js';
import { errorHandler, notFoundHandler } from '../src/app/middleware/errorHandler.js';
import { createCategoryImageStore, MAX_CATEGORY_IMAGE_BYTES } from '../src/app/modules/stationCategory/stationCategory.images.js';
import { createStationCategoryRouter } from '../src/app/modules/stationCategory/stationCategory.route.js';
import { createStationCategoryService } from '../src/app/modules/stationCategory/stationCategory.services.js';
import { signAccessToken } from '../src/app/utils/jwt.js';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jW5kAAAAASUVORK5CYII=',
  'base64',
);

function createMemoryPrisma() {
  const users = [
    { id: 'owner-1', role: 'OWNER', status: 'ACTIVE' },
    { id: 'employee-1', role: 'EMPLOYEE', status: 'ACTIVE' },
    { id: 'customer-1', role: 'CUSTOMER', status: 'ACTIVE' },
  ];
  const categories = [];
  let nextId = 1;
  const equal = (record, where) => Object.entries(where || {})
    .every(([key, value]) => record[key] === value);

  return {
    users,
    categories,
    user: {
      async findUnique({ where }) {
        return users.find((user) => equal(user, where)) ?? null;
      },
    },
    stationCategory: {
      async create({ data }) {
        const category = {
          id: `category-${nextId++}`,
          isActive: true,
          imageName: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        categories.push(category);
        return category;
      },
      async findMany({ where }) {
        return categories.filter((category) => equal(category, where));
      },
      async findUnique({ where }) {
        return categories.find((category) => equal(category, where)) ?? null;
      },
      async update({ where, data }) {
        const category = categories.find((item) => equal(item, where));
        if (!category) throw new Error('Category not found');
        Object.assign(category, data, { updatedAt: new Date() });
        return category;
      },
    },
    async $transaction(operation) {
      return operation({
        $queryRaw: async (_query, ...values) => (
          categories.some((category) => category.id === values[0])
            ? [{ id: values[0] }]
            : []
        ),
        stationCategory: this.stationCategory,
      });
    },
  };
}

test('Owner image uploads are validated, replace old files, and remain role-protected', async () => {
  process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';
  const originalBlobEnvironment = {
    BLOB_READ_WRITE_TOKEN: process.env.BLOB_READ_WRITE_TOKEN,
    BLOB_STORE_ID: process.env.BLOB_STORE_ID,
    VERCEL_OIDC_TOKEN: process.env.VERCEL_OIDC_TOKEN,
    BLOB_WEBHOOK_PUBLIC_KEY: process.env.BLOB_WEBHOOK_PUBLIC_KEY,
  };
  delete process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.BLOB_STORE_ID;
  delete process.env.VERCEL_OIDC_TOKEN;
  delete process.env.BLOB_WEBHOOK_PUBLIC_KEY;
  const prisma = createMemoryPrisma();
  const imageDirectory = await mkdtemp(path.join(os.tmpdir(), 'PlaySphere-category-images-'));
  const app = express();
  app.use(express.json());
  app.use('/api/categories', createStationCategoryRouter(
    createStationCategoryService(prisma),
    createAuthenticate(prisma),
    { imageDirectory },
  ));
  app.use(notFoundHandler);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const tokens = Object.fromEntries(prisma.users.map((user) => [
    user.role,
    signAccessToken(user),
  ]));

  async function request(url, { method = 'GET', token, body, contentType } = {}) {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (contentType) headers['content-type'] = contentType;
    const response = await fetch(`${baseUrl}${url}`, {
      method,
      headers,
      body,
    });
    const responseType = response.headers.get('content-type') || '';
    const bytes = Buffer.from(await response.arrayBuffer());
    return {
      status: response.status,
      headers: response.headers,
      body: responseType.includes('application/json')
        ? JSON.parse(bytes.toString('utf8'))
        : bytes,
    };
  }

  try {
    const created = await request('/api/categories', {
      method: 'POST',
      token: tokens.OWNER,
      contentType: 'application/json',
      body: JSON.stringify({ name: 'Console', baseHourlyRate: '25.00' }),
    });
    assert.equal(created.status, 201);
    const category = created.body.data.category;
    assert.equal(category.imageUrl, null);
    const uploadTokenBody = JSON.stringify({
      type: 'blob.generate-client-token',
      payload: {
        pathname: `category-images/${category.id}/6c9ca805-3f13-404d-9665-6e131f7832b1.png`,
      },
    });
    assert.equal((await request(`/api/categories/${category.id}/image/upload-token`, {
      method: 'POST',
      token: tokens.EMPLOYEE,
      contentType: 'application/json',
      body: uploadTokenBody,
    })).status, 403);
    const unconfiguredUpload = await request(
      `/api/categories/${category.id}/image/upload-token`,
      {
        method: 'POST',
        token: tokens.OWNER,
        contentType: 'application/json',
        body: uploadTokenBody,
      },
    );
    assert.equal(unconfiguredUpload.status, 503);
    assert.match(unconfiguredUpload.body.message, /BLOB_READ_WRITE_TOKEN/);
    assert.equal((await request(`/api/categories/${category.id}/image`, {
      token: tokens.OWNER,
    })).status, 404);
    assert.equal((await request(`/api/categories/${category.id}/image`)).status, 401);

    const upload = (token, file = png, type = 'image/png') => request(
      `/api/categories/${category.id}/image`,
      { method: 'PUT', token, body: file, contentType: type },
    );
    assert.equal((await upload(tokens.EMPLOYEE)).status, 403);
    assert.equal((await upload(tokens.CUSTOMER)).status, 403);

    const firstUpload = await upload(tokens.OWNER);
    assert.equal(firstUpload.status, 200);
    assert.match(firstUpload.body.data.category.imageUrl, /^\/api\/categories\/.+\/image\?v=/);
    const firstImageName = prisma.categories[0].imageName;
    assert.match(firstImageName, /\.png$/);

    const employeeImage = await request(firstUpload.body.data.category.imageUrl, {
      token: tokens.EMPLOYEE,
    });
    assert.equal(employeeImage.status, 200, JSON.stringify(employeeImage.body));
    assert.match(employeeImage.headers.get('content-type'), /image\/png/);
    assert.equal(employeeImage.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(employeeImage.body, png);
    assert.equal((await request(firstUpload.body.data.category.imageUrl, {
      token: tokens.CUSTOMER,
    })).status, 200);

    const replacement = await upload(tokens.OWNER);
    assert.equal(replacement.status, 200);
    assert.notEqual(prisma.categories[0].imageName, firstImageName);
    assert.deepEqual(await readdir(imageDirectory), [prisma.categories[0].imageName]);
    assert.equal((await request(`/api/categories/${category.id}/image`, {
      method: 'DELETE',
      token: tokens.EMPLOYEE,
    })).status, 403);
    assert.equal((await request(`/api/categories/${category.id}/image`, {
      method: 'DELETE',
      token: tokens.CUSTOMER,
    })).status, 403);
    const removed = await request(`/api/categories/${category.id}/image`, {
      method: 'DELETE',
      token: tokens.OWNER,
    });
    assert.equal(removed.status, 200);
    assert.equal(removed.body.data.category.imageUrl, null);
    assert.equal(prisma.categories[0].imageName, null);
    assert.deepEqual(await readdir(imageDirectory), []);
    assert.equal((await request(`/api/categories/${category.id}/image`, {
      method: 'DELETE',
      token: tokens.OWNER,
    })).status, 200);

    assert.equal((await upload(tokens.OWNER, png, 'image/jpeg')).status, 415);
    assert.equal((await upload(tokens.OWNER, Buffer.from('not an image'), 'image/jpeg')).status, 415);
    const oversized = Buffer.concat([
      png,
      Buffer.alloc(MAX_CATEGORY_IMAGE_BYTES + 1 - png.length),
    ]);
    assert.equal((await upload(tokens.OWNER, oversized)).status, 413);
    assert.equal((await request(`/api/categories/${category.id}`, {
      method: 'PATCH',
      token: tokens.OWNER,
      contentType: 'application/json',
      body: JSON.stringify({ imageName: 'unsafe.png' }),
    })).status, 400);
  } finally {
    for (const [key, value] of Object.entries(originalBlobEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    server.close();
    await once(server, 'close');
    await rm(imageDirectory, { recursive: true, force: true });
  }
});

test('production Owner image upload issues a constrained presigned URL using OIDC', async () => {
  process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';
  const originalEnvironment = {
    NODE_ENV: process.env.NODE_ENV,
    BLOB_READ_WRITE_TOKEN: process.env.BLOB_READ_WRITE_TOKEN,
    BLOB_STORE_ID: process.env.BLOB_STORE_ID,
    VERCEL_OIDC_TOKEN: process.env.VERCEL_OIDC_TOKEN,
    BLOB_WEBHOOK_PUBLIC_KEY: process.env.BLOB_WEBHOOK_PUBLIC_KEY,
  };
  process.env.NODE_ENV = 'production';
  process.env.BLOB_STORE_ID = 'store_test';
  process.env.VERCEL_OIDC_TOKEN = 'oidc-test-token';
  process.env.BLOB_WEBHOOK_PUBLIC_KEY = 'test-webhook-public-key';
  delete process.env.BLOB_READ_WRITE_TOKEN;

  const prisma = createMemoryPrisma();
  const issuedTokens = [];
  let delegatedSigningSecret = '';
  const blobClient = {
    async issueSignedToken(options) {
      issuedTokens.push(options);
      delegatedSigningSecret = 'server-only-client-signing-secret';
      return {
        delegationToken: 'public-delegation-token',
        clientSigningToken: delegatedSigningSecret,
        validUntil: options.validUntil,
      };
    },
    async handleUploadPresigned({ body, getSignedToken, webhookPublicKey }) {
      assert.equal(webhookPublicKey, 'test-webhook-public-key');
      assert.equal(body.type, 'blob.generate-presigned-url');
      const { token, urlOptions } = await getSignedToken(
        body.payload.pathname,
        body.payload.clientPayload,
        body.payload.multipart,
      );
      assert.equal(token.clientSigningToken, delegatedSigningSecret);
      assert.equal(urlOptions.maximumSizeInBytes, MAX_CATEGORY_IMAGE_BYTES);
      return {
        type: body.type,
        presignedUrlPayload: {
          url: 'https://blob.example.invalid/presigned-upload',
        },
      };
    },
  };

  const imageDirectory = await mkdtemp(path.join(os.tmpdir(), 'PlaySphere-oidc-category-images-'));
  const app = express();
  app.use(express.json());
  app.use('/api/categories', createStationCategoryRouter(
    createStationCategoryService(prisma),
    createAuthenticate(prisma),
    { imageDirectory, blobClient },
  ));
  app.use(notFoundHandler);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const tokens = Object.fromEntries(prisma.users.map((user) => [
    user.role,
    signAccessToken(user),
  ]));

  async function request(url, { token, body } = {}) {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await fetch(`${baseUrl}${url}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    return {
      status: response.status,
      body: await response.json(),
    };
  }

  try {
    const created = await request('/api/categories', {
      token: tokens.OWNER,
      body: { name: 'Console', baseHourlyRate: '25.00' },
    });
    assert.equal(created.status, 201);
    const category = created.body.data.category;
    const pathname = `category-images/${category.id}/6c9ca805-3f13-404d-9665-6e131f7832b1.png`;
    const body = {
      type: 'blob.generate-presigned-url',
      payload: { pathname, clientPayload: null, multipart: false },
    };
    const endpoint = `/api/categories/${category.id}/image/upload-token`;

    assert.equal((await request(endpoint, { body })).status, 401);
    assert.equal((await request(endpoint, { token: tokens.EMPLOYEE, body })).status, 403);
    const upload = await request(endpoint, { token: tokens.OWNER, body });

    assert.equal(upload.status, 200);
    assert.equal(upload.body.type, 'blob.generate-presigned-url');
    assert.equal(upload.body.presignedUrlPayload.url, 'https://blob.example.invalid/presigned-upload');
    assert.doesNotMatch(JSON.stringify(upload.body), /server-only-client-signing-secret|oidc-test-token/);
    assert.equal(issuedTokens.length, 1);
    assert.equal(issuedTokens[0].pathname, pathname);
    assert.deepEqual(issuedTokens[0].operations, ['put']);
    assert.deepEqual(issuedTokens[0].allowedContentTypes, ['image/png']);
    assert.equal(issuedTokens[0].maximumSizeInBytes, MAX_CATEGORY_IMAGE_BYTES);
    assert.equal(Object.hasOwn(issuedTokens[0], 'token'), false);
    assert.ok(issuedTokens[0].validUntil > Date.now());
  } finally {
    for (const [key, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    server.close();
    await once(server, 'close');
    await rm(imageDirectory, { recursive: true, force: true });
  }
});

test('category image store accepts supported signatures and rejects unsupported content', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'PlaySphere-image-validation-'));
  const store = createCategoryImageStore(directory);
  try {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0xff, 0xd9]);
    const webp = Buffer.alloc(20);
    webp.write('RIFF', 0, 'ascii');
    webp.writeUInt32LE(webp.length - 8, 4);
    webp.write('WEBP', 8, 'ascii');
    webp.write('VP8 ', 12, 'ascii');
    webp.writeUInt32LE(0, 16);
    const jpgName = await store.save(jpeg, 'image/jpeg');
    const webpName = await store.save(webp, 'image/webp');
    const pngName = await store.save(png, 'image/png');
    assert.match(jpgName, /\.jpg$/);
    assert.match(webpName, /\.webp$/);
    assert.match(pngName, /\.png$/);
    await assert.rejects(store.save(Buffer.from('MZ executable'), 'image/png'), {
      statusCode: 415,
    });
    await assert.rejects(store.save(png, 'image/gif'), { statusCode: 415 });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
