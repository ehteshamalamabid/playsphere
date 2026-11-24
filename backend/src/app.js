import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { createAuthenticate } from './middleware/authenticate.js';
import { createAuthService } from './services/authService.js';
import { createUserService } from './services/userService.js';
import { createAuthRouter } from './routes/authRoutes.js';
import healthRoutes from './routes/healthRoutes.js';
import { createUserRouter } from './routes/userRoutes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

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
