import { prisma, disconnectPrisma } from '../app/lib/prisma.js';

try {
  await prisma.$queryRawUnsafe('SELECT 1');
  const tables = await prisma.$queryRawUnsafe(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name IN (
        'User',
        'StationCategory',
        'Station',
        'Reservation',
        'GamingSession',
        'Payment'
      )
    ORDER BY table_name
  `);
  const foreignKeys = await prisma.$queryRawUnsafe(`
    SELECT COUNT(*)::int AS count
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND constraint_type = 'FOREIGN KEY'
  `);

  const tableNames = tables.map((table) => table.table_name).sort();
  const expectedTables = [
    'GamingSession',
    'Payment',
    'Reservation',
    'Station',
    'StationCategory',
    'User',
  ];
  const tablesExist = expectedTables.every((name) => tableNames.includes(name));

  if (!tablesExist) {
    throw new Error('One or more expected tables are missing');
  }

  console.log('Database connection successful');
  console.log(`Verified ${tableNames.length} core tables`);
  console.log(`Verified ${foreignKeys[0].count} foreign-key constraints`);
} catch (error) {
  console.error('Database connection failed');
  process.exitCode = 1;
} finally {
  await disconnectPrisma();
}
