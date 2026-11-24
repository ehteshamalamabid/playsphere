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

app.use(healthRoutes);
app.use('/api/auth', createAuthRouter(createAuthService(prisma)));
app.use('/api/users', createUserRouter(createUserService(prisma), authenticate));

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
