import { Router } from 'express';
import { createCategoryImageStore, isVercelBlobUrl } from '../stationCategory/stationCategory.images.js';
import { validateGuestReservationCreate } from '../reservation/reservation.validations.js';
import { validateAvailabilityQuery } from '../reservation/reservation.validations.js';
import { validateId } from '../../utils/requestValidation.js';
import { HttpError } from '../../utils/httpError.js';
import { validateOnlineReference } from '../payment/payment.validations.js';

const requestWindows = new Map();
const windowMs = 60 * 1000;
const maxRequestsPerWindow = 120;
const maxBookingRequestsPerWindow = 8;

function rateLimit(limit) {
  return (req, res, next) => {
    const now = Date.now();
    const key = `${req.ip || 'unknown'}:${limit}`;
    const current = requestWindows.get(key);
    const bucket = current && current.expiresAt > now
      ? current
      : { count: 0, expiresAt: now + windowMs };
    bucket.count += 1;
    requestWindows.set(key, bucket);
    if (requestWindows.size > 2000) {
      for (const [entry, value] of requestWindows) {
        if (value.expiresAt <= now) requestWindows.delete(entry);
      }
    }
    if (bucket.count > limit) {
      res.set('Retry-After', String(Math.ceil((bucket.expiresAt - now) / 1000)));
      return res.status(429).json({
        status: 'error',
        message: 'Too many booking requests. Please wait and try again.',
      });
    }
    return next();
  };
}

function validateGuestCreate(req, res, next) {
  try {
    req.validatedBody = validateGuestReservationCreate(req.body);
    const requestKey = req.get('idempotency-key');
    const accessToken = req.get('x-booking-access-token');
    if (typeof requestKey !== 'string' || requestKey.length < 20 || requestKey.length > 100) {
      throw new HttpError(400, 'A valid Idempotency-Key header is required');
    }
    if (typeof accessToken !== 'string' || accessToken.length < 32 || accessToken.length > 256) {
      throw new HttpError(400, 'A valid X-Booking-Access-Token header is required');
    }
    req.bookingRequestKey = requestKey;
    req.bookingAccessToken = accessToken;
    return next();
  } catch (error) {
    return next(error);
  }
}

function guestToken(req, res, next) {
  const token = req.get('x-booking-access-token');
  if (typeof token !== 'string' || token.length < 32 || token.length > 256) {
    return next(new HttpError(401, 'A valid booking access token is required'));
  }
  req.bookingAccessToken = token;
  return next();
}

function publicCategory(category) {
  return {
    id: category.id,
    name: category.name,
    description: category.description,
    baseHourlyRate: category.baseHourlyRate,
    imageUrl: category.imageUrl
      ? isVercelBlobUrl(category.imageUrl)
        ? category.imageUrl
        : `/api/public/categories/${encodeURIComponent(category.id)}/image`
      : null,
  };
}

export function createPublicRouter({
  prisma,
  categoryService,
  stationService,
  reservationService,
  paymentService,
}) {
  const router = Router();
  const imageStore = createCategoryImageStore();
  const publicLimit = rateLimit(maxRequestsPerWindow);
  const bookingLimit = rateLimit(maxBookingRequestsPerWindow);

  router.use(publicLimit);
  router.get('/business-hours', async (req, res) => {
    const businessHours = await prisma.businessHours.findUnique({ where: { id: 'cafe' } });
    res.status(200).json({ status: 'success', data: { businessHours } });
  });
  router.get('/categories', async (req, res) => {
    const categories = await categoryService.getCategories({ isActive: true });
    res.status(200).json({
      status: 'success',
      data: { categories: categories.map(publicCategory) },
    });
  });
  router.get('/categories/:categoryId/stations', async (req, res) => {
    const categoryId = validateId(req.params.categoryId, 'categoryId');
    const category = await categoryService.getCategory(categoryId);
    if (!category.isActive) throw new HttpError(404, 'Category not found');
    const stations = await stationService.getPublicStations(categoryId);
    res.status(200).json({
      status: 'success',
      data: {
        stations: stations.map((station) => ({
          id: station.id,
          stationNumber: station.stationNumber,
          status: station.status,
          categoryId: station.categoryId,
          hourlyRate: station.hourlyRateOverride ?? station.category.baseHourlyRate,
        })),
      },
    });
  });
  router.get('/categories/:categoryId/image', async (req, res, next) => {
    const categoryId = validateId(req.params.categoryId, 'categoryId');
    const imageName = await categoryService.getPublicCategoryImageName(categoryId);
    if (isVercelBlobUrl(imageName)) {
      res.redirect(302, imageName);
      return;
    }
    res.sendFile(imageStore.getPath(imageName), {
      headers: {
        'Cache-Control': 'public, max-age=300',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    }, (error) => {
      if (error) next(error);
    });
  });
  router.get('/availability', async (req, res) => {
    const interval = validateAvailabilityQuery(req.query);
    const result = await reservationService.checkAvailability(interval);
    res.status(200).json({ status: 'success', data: result });
  });
  router.post('/holds', bookingLimit, validateGuestCreate, async (req, res) => {
    const hold = await paymentService.createGuestHold(
      req.validatedBody,
      req.bookingRequestKey,
      req.bookingAccessToken,
    );
    res.status(201).json({
      status: 'success',
      data: {
        hold: {
          id: hold.id,
          stationId: hold.stationId,
          startAt: hold.startAt,
          endAt: hold.endAt,
          hourlyRateSnapshot: hold.hourlyRateSnapshot,
          estimatedCost: hold.estimatedCost,
          advanceAmount: hold.advanceAmount,
          status: hold.status,
          expiresAt: hold.expiresAt,
          reservationId: hold.reservationId,
          paymentInstructions: 'Send the advance using BKASH, NAGAD, CARD, or BANK_TRANSFER and submit its transaction reference before expiry.',
        },
      },
    });
  });
  router.get('/holds/:holdId', bookingLimit, guestToken, async (req, res) => {
    const holdId = validateId(req.params.holdId, 'holdId');
    const hold = await paymentService.getGuestHold(holdId, req.bookingAccessToken);
    res.status(200).json({ status: 'success', data: { hold } });
  });
  router.post('/holds/:holdId/payment', bookingLimit, guestToken, async (req, res) => {
    const holdId = validateId(req.params.holdId, 'holdId');
    const payment = await paymentService.submitHoldPayment(
      { id: null, role: 'GUEST' },
      holdId,
      validateOnlineReference(req.body),
      req.bookingAccessToken,
    );
    res.status(201).json({
      status: 'success',
      data: {
        payment: {
          id: payment.id,
          amount: payment.amount,
          method: payment.method,
          status: payment.status,
          verificationStatus: payment.verificationStatus,
          reference: payment.reference,
          createdAt: payment.createdAt,
        },
      },
    });
  });

  return router;
}
