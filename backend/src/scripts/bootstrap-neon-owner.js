import 'dotenv/config';
import { isIP } from 'node:net';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateRegistration } from '../app/modules/auth/auth.validations.js';
import { hashPassword } from '../app/utils/password.js';

const FORBIDDEN_DATABASES = new Set([
  'playsphereai',
  'playsphere_phase7_test',
]);

class NeonBootstrapError extends Error {}

function parseDatabaseUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new NeonBootstrapError('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new NeonBootstrapError('DATABASE_URL must use PostgreSQL.');
  }
  if (!['require', 'verify-ca', 'verify-full'].includes(url.searchParams.get('sslmode')?.toLowerCase())) {
    throw new NeonBootstrapError('DATABASE_URL must require TLS with sslmode=require, verify-ca, or verify-full.');
  }

  let databaseName;
  try {
    databaseName = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
  } catch {
    throw new NeonBootstrapError('DATABASE_URL contains an invalid database name.');
  }
  if (!databaseName || !url.hostname) {
    throw new NeonBootstrapError('DATABASE_URL must include a database name and host.');
  }

  return {
    databaseName,
    host: url.hostname.toLowerCase().replace(/\.$/, ''),
    port: url.port ? Number(url.port) : 5432,
  };
}

export function getNeonOwnerConfiguration(environment = process.env) {
  if (!environment.DATABASE_URL) {
    throw new NeonBootstrapError('DATABASE_URL is required.');
  }

  const target = parseDatabaseUrl(environment.DATABASE_URL);
  if (!target.host.endsWith('.neon.tech')) {
    throw new NeonBootstrapError('The confirmed host must be a Neon PostgreSQL hostname.');
  }
  if (FORBIDDEN_DATABASES.has(target.databaseName.toLowerCase())) {
    throw new NeonBootstrapError('Refusing to run against a protected development or test database.');
  }
  if (environment.NEON_OWNER_BOOTSTRAP_DATABASE !== target.databaseName) {
    throw new NeonBootstrapError(
      'NEON_OWNER_BOOTSTRAP_DATABASE must exactly match the database name in DATABASE_URL.',
    );
  }
  const confirmedHost = environment.NEON_OWNER_BOOTSTRAP_HOST
    ?.trim()
    .toLowerCase()
    .replace(/\.$/, '');
  if (!confirmedHost || confirmedHost !== target.host) {
    throw new NeonBootstrapError(
      'NEON_OWNER_BOOTSTRAP_HOST must exactly match the Neon host in DATABASE_URL.',
    );
  }

  if (!environment.OWNER_NAME?.trim() || !environment.OWNER_EMAIL?.trim() || !environment.OWNER_PASSWORD) {
    throw new NeonBootstrapError(
      'Set OWNER_NAME, OWNER_EMAIL, and OWNER_PASSWORD before running this script.',
    );
  }

  try {
    return {
      owner: validateRegistration({
        name: environment.OWNER_NAME,
        email: environment.OWNER_EMAIL,
        password: environment.OWNER_PASSWORD,
      }),
      target,
    };
  } catch (error) {
    if (error?.name === 'HttpError' && error.statusCode === 400) {
      throw new NeonBootstrapError(error.message);
    }
    throw error;
  }
}

export async function verifyConnectedNeonTarget(transaction, target) {
  const [connected] = await transaction.$queryRaw`
    SELECT
      current_database() AS database_name,
      inet_server_addr()::text AS server_address,
      inet_server_port() AS server_port,
      (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()) AS tls_enabled
  `;

  if (connected?.database_name !== target.databaseName) {
    throw new NeonBootstrapError(
      'Connected PostgreSQL database does not match NEON_OWNER_BOOTSTRAP_DATABASE.',
    );
  }
  if (
    typeof connected.server_address !== 'string' ||
    !isIP(connected.server_address) ||
    Number(connected.server_port) !== target.port ||
    connected.tls_enabled !== true
  ) {
    throw new NeonBootstrapError(
      'Connected PostgreSQL server address is unavailable, the port differs, or TLS is not enabled.',
    );
  }
}

export async function createNeonOwnerAccount(
  prisma,
  owner,
  target,
  { hash = hashPassword } = {},
) {
  return prisma.$transaction(async (transaction) => {
    await transaction.$executeRaw`SELECT pg_advisory_xact_lock(785912605613260880::bigint)`;
    await verifyConnectedNeonTarget(transaction, target);

    const existingOwner = await transaction.user.findFirst({
      where: { role: 'OWNER' },
      select: { id: true },
    });
    if (existingOwner) {
      throw new NeonBootstrapError(
        'An OWNER account already exists. No account was changed.',
      );
    }

    const existingAccount = await transaction.user.findUnique({
      where: { email: owner.email },
      select: { id: true },
    });
    if (existingAccount) {
      throw new NeonBootstrapError(
        'An account with OWNER_EMAIL already exists. This script will not update or promote an existing account.',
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
        throw new NeonBootstrapError(
          'An account with OWNER_EMAIL already exists. No existing account was changed.',
        );
      }
      throw error;
    }
  });
}

async function main() {
  const { owner, target } = getNeonOwnerConfiguration();
  const { prisma, disconnectPrisma } = await import('../app/lib/prisma.js');

  try {
    await createNeonOwnerAccount(prisma, owner, target);
    console.log(`Owner account created for the confirmed Neon database "${target.databaseName}".`);
  } finally {
    await disconnectPrisma();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    if (error instanceof NeonBootstrapError) {
      console.error(`Neon Owner bootstrap refused: ${error.message}`);
    } else {
      console.error(
        'Neon Owner bootstrap failed. Check Neon connectivity and configuration; credentials and connection details were not printed.',
      );
    }
    process.exitCode = 1;
  });
}
