import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required');
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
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
