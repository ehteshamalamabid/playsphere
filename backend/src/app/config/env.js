import 'dotenv/config';

const nodeEnv = process.env.NODE_ENV || 'development';
const port = Number.parseInt(process.env.PORT || '5000', 10);
const configuredCorsOrigins = process.env.CORS_ORIGIN
  ?.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

if (nodeEnv === 'production' && !configuredCorsOrigins?.length) {
  throw new Error('CORS_ORIGIN must contain the deployed frontend origin in production');
}

if (configuredCorsOrigins?.some((origin) => origin === '*')) {
  throw new Error('CORS_ORIGIN must not use a wildcard origin');
}

if (configuredCorsOrigins) {
  for (const origin of configuredCorsOrigins) {
    let parsedOrigin;
    try {
      parsedOrigin = new URL(origin);
    } catch {
      throw new Error('CORS_ORIGIN must contain valid origin URLs');
    }
    if (
      parsedOrigin.origin !== origin ||
      (nodeEnv === 'production' &&
        (parsedOrigin.protocol !== 'https:' ||
          ['localhost', '127.0.0.1', '::1'].includes(parsedOrigin.hostname)))
    ) {
      throw new Error('Production CORS_ORIGIN values must be HTTPS frontend origins');
    }
  }
}

export const env = {
  nodeEnv,
  port: Number.isNaN(port) ? 5000 : port,
  corsOrigin: configuredCorsOrigins?.length
    ? configuredCorsOrigins
    : ['http://localhost:5173'],
  databaseUrl: process.env.DATABASE_URL,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1h',
};
