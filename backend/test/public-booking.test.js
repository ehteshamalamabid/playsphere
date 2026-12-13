import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import { errorHandler, notFoundHandler } from '../src/app/middleware/errorHandler.js';
import { createPublicRouter } from '../src/app/modules/public/public.route.js';

test('public browsing, availability, and guest hold creation need no account and expose no guest identity', async () => {
  const futureStart = new Date(Date.now() + 60 * 60 * 1000);
  const futureEnd = new Date(futureStart.getTime() + 60 * 60 * 1000);
  let guestHoldInput;
  const app = express();
  app.use(express.json());
  app.use('/api/public', createPublicRouter({
    prisma: {
      businessHours: {
        async findUnique() {
          return { opensAt: '00:00', closesAt: '23:59' };
        },
      },
    },
    categoryService: {
      async getCategories() {
        return [{
          id: 'category-1',
          name: 'Console',
          description: 'Console gaming',
          baseHourlyRate: '150.00',
          imageUrl: null,
          internalNote: 'must not be public',
        }];
      },
      async getCategory() {
        return { id: 'category-1', isActive: true };
      },
      async getPublicCategoryImageName() {
        return null;
      },
    },
    stationService: {
      async getPublicStations() {
        return [{
          id: 'station-1',
          stationNumber: 'PS-01',
          status: 'AVAILABLE',
          categoryId: 'category-1',
          hourlyRateOverride: null,
          category: { baseHourlyRate: '150.00' },
          guestContact: 'must not be public',
        }];
      },
    },
    reservationService: {
      async checkAvailability() {
        return { available: true };
      },
    },
    paymentService: {
      async createGuestHold(input, requestKey, accessToken) {
        guestHoldInput = { input, requestKey, accessToken };
        return {
          id: 'hold-1',
          stationId: input.stationId,
          startAt: input.startAt,
          endAt: input.endAt,
          hourlyRateSnapshot: '150.00',
          estimatedCost: '150.00',
          advanceAmount: '45.00',
          status: 'ACTIVE',
          expiresAt: new Date(Date.now() + 600000),
          reservationId: null,
          guestName: input.guestName,
          guestContact: input.guestContact,
        };
      },
    },
  }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const categories = await fetch(`${baseUrl}/api/public/categories`).then((response) => response.json());
    assert.deepEqual(Object.keys(categories.data.categories[0]).sort(), [
      'baseHourlyRate', 'description', 'id', 'imageUrl', 'name',
    ]);

    const interval = new URLSearchParams({
      stationId: 'station-1',
      startAt: futureStart.toISOString(),
      endAt: futureEnd.toISOString(),
    });
    const availability = await fetch(`${baseUrl}/api/public/availability?${interval}`)
      .then((response) => response.json());
    assert.deepEqual(availability.data, { available: true });

    const headers = {
      'content-type': 'application/json',
      'idempotency-key': 'guest-request-key-123456',
      'x-booking-access-token': 'guest-access-token-123456789012345678901234',
    };
    const bookingResponse = await fetch(`${baseUrl}/api/public/holds`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        stationId: 'station-1',
        startAt: futureStart.toISOString(),
        endAt: futureEnd.toISOString(),
        guestName: 'Guest Customer',
        guestContact: '+8801712345678',
      }),
    });
    assert.equal(bookingResponse.status, 201);
    const booking = await bookingResponse.json();
    assert.equal(guestHoldInput.input.customerId, undefined);
    assert.equal(guestHoldInput.input.guestName, 'Guest Customer');
    assert.equal(guestHoldInput.requestKey, headers['idempotency-key']);
    assert.equal(guestHoldInput.accessToken, headers['x-booking-access-token']);
    assert.equal('guestName' in booking.data.hold, false);
    assert.equal('guestContact' in booking.data.hold, false);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
