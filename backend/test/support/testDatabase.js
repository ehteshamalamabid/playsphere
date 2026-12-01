import { expectedTestDatabase } from './testDatabaseConfig.js';

const { prisma, disconnectPrisma } = await import('../../src/app/lib/prisma.js');

let databaseIdentity;
try {
  [databaseIdentity] = await prisma.$queryRaw`
    SELECT current_database() AS name
  `;
} catch (error) {
  await disconnectPrisma();
  throw error;
}

if (databaseIdentity.name !== expectedTestDatabase) {
  await disconnectPrisma();
  throw new Error(
    `Refusing integration tests: connected to "${databaseIdentity.name}", expected "${expectedTestDatabase}". No fixtures were touched.`,
  );
}

export { prisma, disconnectPrisma };
