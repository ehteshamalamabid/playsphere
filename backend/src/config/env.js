import 'dotenv/config';

const port = Number.parseInt(process.env.PORT || '5000', 10);

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number.isNaN(port) ? 5000 : port,
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1h',
};
