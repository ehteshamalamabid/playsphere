import express from 'express';
import cors from 'cors';
import { env } from './app/config/env.js';
import { prisma } from './app/lib/prisma.js';
import { createAuthenticate } from './app/middleware/authenticate.js';
import { errorHandler, notFoundHandler } from './app/middleware/errorHandler.js';
import { createAuthRouter } from './app/modules/auth/auth.route.js';
import { createAuthService } from './app/modules/auth/auth.services.js';
import { createUserRouter } from './app/modules/user/user.route.js';
import { createUserService } from './app/modules/user/user.services.js';
import { createStationCategoryRouter } from './app/modules/stationCategory/stationCategory.route.js';
import { createStationCategoryService } from './app/modules/stationCategory/stationCategory.services.js';
import { createStationRouter } from './app/modules/station/station.route.js';
import { createStationService } from './app/modules/station/station.services.js';
import { createReservationRouter } from './app/modules/reservation/reservation.route.js';
import { createReservationService } from './app/modules/reservation/reservation.services.js';
import { createGamingSessionRouter } from './app/modules/gamingSession/gamingSession.route.js';
import { createGamingSessionService } from './app/modules/gamingSession/gamingSession.services.js';
import { createPaymentRouter } from './app/modules/payment/payment.route.js';
import { createPaymentService } from './app/modules/payment/payment.services.js';
import healthRoutes from './app/routes/health.route.js';

const app = express();

app.use(
  cors({
    origin: env.corsOrigin,
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

const authenticate = createAuthenticate(prisma);
const paymentService = createPaymentService(prisma);

app.use(healthRoutes);
app.use('/api/auth', createAuthRouter(createAuthService(prisma)));
app.use('/api/users', createUserRouter(createUserService(prisma), authenticate));
app.use(
  '/api/categories',
  createStationCategoryRouter(createStationCategoryService(prisma), authenticate),
);
app.use('/api/stations', createStationRouter(createStationService(prisma), authenticate));
app.use(
  '/api/reservations',
  createReservationRouter(createReservationService(prisma, paymentService), authenticate),
);
app.use(
  '/api/sessions',
  createGamingSessionRouter(createGamingSessionService(prisma, paymentService), authenticate),
);
app.use(
  '/api/payments',
  createPaymentRouter(createPaymentService(prisma), authenticate),
);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
