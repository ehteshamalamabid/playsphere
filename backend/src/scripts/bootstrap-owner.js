import 'dotenv/config';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateRegistration } from '../app/modules/auth/auth.validations.js';
import { hashPassword } from '../app/utils/password.js';

const DEVELOPMENT_DATABASE = 'Playsphereai';
const TEST_DATABASE = 'playsphere_phase7_test';

class BootstrapError extends Error {}

function getDatabaseName(databaseUrl) {
  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new BootstrapError('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new BootstrapError('DATABASE_URL must use PostgreSQL.');
  }

  try {
    return decodeURIComponent(url.pathname.replace(/^\/+/, ''));
  } catch {
    throw new BootstrapError('DATABASE_URL contains an invalid database name.');
  }
}

export function getOwnerConfiguration(environment = process.env) {
  if ((environment.NODE_ENV || 'development') !== 'development') {
    throw new BootstrapError('Owner bootstrap is restricted to NODE_ENV=development.');
  }

  if (!environment.DATABASE_URL) {
    throw new BootstrapError('DATABASE_URL is required.');
  }

  const databaseName = getDatabaseName(environment.DATABASE_URL);
  if (databaseName === TEST_DATABASE) {
    throw new BootstrapError(
      `Refusing to run against the forbidden test database "${TEST_DATABASE}".`,
    );
  }
  if (databaseName !== DEVELOPMENT_DATABASE) {
    throw new BootstrapError(
      `Refusing to run: only the "${DEVELOPMENT_DATABASE}" database is allowed.`,
    );
  }

  if (!environment.OWNER_EMAIL?.trim() || !environment.OWNER_PASSWORD) {
    throw new BootstrapError('Set OWNER_EMAIL and OWNER_PASSWORD before running this script.');
  }

  try {
    return validateRegistration({
      name: environment.OWNER_NAME?.trim() || 'PlaySphere Owner',
      email: environment.OWNER_EMAIL,
      password: environment.OWNER_PASSWORD,
    });
  } catch (error) {
    if (error?.name === 'HttpError' && error.statusCode === 400) {
      throw new BootstrapError(error.message);
    }
    throw error;
  }
}

export async function createOwnerAccount(prisma, owner, { hash = hashPassword } = {}) {
  return prisma.$transaction(async (transaction) => {
    // The lock function returns PostgreSQL void; executeRaw avoids deserializing that result.
    await transaction.$executeRaw`SELECT pg_advisory_xact_lock(785912605613260880::bigint)`;

    const existingOwner = await transaction.user.findFirst({
      where: { role: 'OWNER' },
      select: { id: true },
    });
    if (existingOwner) {
      throw new BootstrapError(
        'An OWNER account already exists. Use that account or resolve access through an authorized administrative process; no account was changed.',
      );
    }

    const existingAccount = await transaction.user.findUnique({
      where: { email: owner.email },
      select: { id: true },
    });
    if (existingAccount) {
      throw new BootstrapError(
        'An account with OWNER_EMAIL already exists. This script will not update or promote an existing account; verify the account and resolve it through an authorized administrative process.',
      );
    }

    const passwordHash = await hash(owner.password);
    try {
      return await transaction.user.create({
        data: {
          name: owner.name,
          email: owner.email,
          passwordHash,
          role: 'OWNER',
          status: 'ACTIVE',
        },
        select: { id: true },
      });
    } catch (error) {
      if (error?.code === 'P2002') {
        throw new BootstrapError(
          'An account with OWNER_EMAIL already exists. No existing account was changed.',
        );
      }
      throw error;
    }
  });
}

function sanitizeDiagnosticMessage(message, environment) {
  let safeMessage = String(message);
  const secrets = [
    environment.DATABASE_URL,
    environment.OWNER_PASSWORD,
    environment.JWT_SECRET,
  ]
    .filter((secret) => typeof secret === 'string' && secret.length > 0)
    .sort((left, right) => right.length - left.length);

  for (const secret of secrets) {
    safeMessage = safeMessage.split(secret).join('[redacted]');
  }

  return safeMessage
    .replace(/postgres(?:ql)?:\/\/[^\s"'`<>]+/gi, '[redacted PostgreSQL URL]')
    .replace(
      /\b((?:[A-Z0-9_]*(?:PASSWORD|SECRET|TOKEN|API_KEY|PRIVATE_KEY|ACCESS_KEY))|DATABASE_URL|password|secret|token)\b\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi,
      '$1=[redacted]',
    )
    .replace(/\bfor user\s+("[^"]*"|'[^']*'|[^\s,;]+)/gi, 'for user [redacted]')
    .slice(0, 1000);
}

function getPostgresSqlState(metadata) {
  const cause = metadata?.driverAdapterError?.cause;
  const candidates = [
    cause?.code,
    cause?.sqlState,
    cause?.sqlstate,
    metadata?.code,
  ];

  return candidates.find(
    (candidate) => typeof candidate === 'string' && /^[0-9A-Z]{5}$/i.test(candidate),
  )?.toUpperCase();
}

export function formatBootstrapFailure(error, environment = process.env) {
  if (error instanceof BootstrapError) {
    return `Owner bootstrap refused: ${error.message}`;
  }
  if (error?.name === 'HttpError' && error.statusCode === 400) {
    return `Owner bootstrap refused: ${error.message}`;
  }

  if (typeof error?.code === 'string' && /^[A-Z][A-Z0-9]+$/.test(error.code)) {
    const metadata = error.meta;
    const driverCause = metadata?.driverAdapterError?.cause;
    const sqlState = getPostgresSqlState(metadata);
    const header =
      `Owner bootstrap failed (Prisma ${error.code}; PostgreSQL SQLSTATE ${sqlState ?? 'unavailable'}).`;

    if (driverCause?.kind === 'UnsupportedNativeDataType') {
      const type = sanitizeDiagnosticMessage(driverCause.type || 'unknown', environment);
      return `${header}\nPrisma adapter error: UnsupportedNativeDataType (${type}). The SQL statement succeeded, but Prisma could not deserialize the PostgreSQL result type; PostgreSQL returned no statement error or SQLSTATE.`;
    }

    const databaseMessage = driverCause?.message ?? metadata?.message;
    if (typeof databaseMessage === 'string' && databaseMessage.trim()) {
      return `${header}\nDatabase error: ${sanitizeDiagnosticMessage(databaseMessage, environment)}`;
    }

    return `${header} Check PostgreSQL and backend configuration; Prisma provided no further safe database details.`;
  }

  return 'Owner bootstrap failed. Check PostgreSQL connectivity and backend configuration; credentials were not printed.';
}

async function main() {
  const owner = getOwnerConfiguration();
  const { prisma, disconnectPrisma } = await import('../app/lib/prisma.js');

  try {
    const databases = await prisma.$queryRaw`SELECT current_database() AS database_name`;
    if (databases[0]?.database_name !== DEVELOPMENT_DATABASE) {
      throw new BootstrapError(
        `Refusing to run: the connected database is not "${DEVELOPMENT_DATABASE}". No account was created.`,
      );
    }

    await createOwnerAccount(prisma, owner);
    console.log('Owner account created successfully.');
  } finally {
    await disconnectPrisma();
  }
}

function reportFailure(error) {
  console.error(formatBootstrapFailure(error));
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(reportFailure);
}
