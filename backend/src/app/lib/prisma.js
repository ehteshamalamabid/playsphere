import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required');
}

function positiveInteger(value, fallback) {
  const parsed = Number.parseInt(value || '', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: positiveInteger(process.env.DATABASE_POOL_MAX, 5),
  idleTimeoutMillis: positiveInteger(process.env.DATABASE_POOL_IDLE_TIMEOUT_MS, 10000),
  connectionTimeoutMillis: positiveInteger(process.env.DATABASE_POOL_CONNECTION_TIMEOUT_MS, 5000),
  allowExitOnIdle: true,
});

const adapter = new PrismaPg(pool);

const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.prismaClient ??
  new PrismaClient({
    adapter,
  });

export async function disconnectPrisma() {
  await prisma.$disconnect();
  await pool.end();
}

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prismaClient = prisma;
}
