import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { del, put } from '@vercel/blob';
import { CATEGORY_IMAGE_TYPES, createCategoryImageStore, isVercelBlobUrl, validateCategoryImageBuffer } from '../app/modules/stationCategory/stationCategory.images.js';
import { hasBlobStorageConfiguration } from '../app/modules/stationCategory/stationCategory.blob.js';

const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const imageStore = createCategoryImageStore(
  path.join(backendDirectory, 'uploads', 'category-images'),
);

function assertMigrationTarget() {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) throw new Error('DATABASE_URL is required');

  const databaseUrl = new URL(rawUrl);
  const databaseName = decodeURIComponent(databaseUrl.pathname.replace(/^\//, ''));
  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)) {
    throw new Error('DATABASE_URL must be a PostgreSQL URL');
  }
  if (['playsphereai', 'playsphere_phase7_test'].includes(databaseName.toLowerCase())) {
    throw new Error('Refusing to migrate images for the protected development or test database');
  }
  if (process.env.CATEGORY_IMAGE_MIGRATION_DATABASE !== databaseName) {
    throw new Error('CATEGORY_IMAGE_MIGRATION_DATABASE must exactly match the target database name');
  }
  if (
    !process.env.CATEGORY_IMAGE_MIGRATION_HOST ||
    process.env.CATEGORY_IMAGE_MIGRATION_HOST.trim().toLowerCase() !== databaseUrl.hostname.toLowerCase()
  ) {
    throw new Error('CATEGORY_IMAGE_MIGRATION_HOST must exactly match the target database host');
  }
}

async function migrate() {
  assertMigrationTarget();
  const apply = process.argv.includes('--apply');
  if (apply && !hasBlobStorageConfiguration()) {
    throw new Error(
      'Connect a Vercel Blob store for OIDC authentication or configure BLOB_READ_WRITE_TOKEN before applying the image migration',
    );
  }

  const { prisma, disconnectPrisma } = await import('../app/lib/prisma.js');
  try {
    const categories = await prisma.stationCategory.findMany({
      where: { imageName: { not: null } },
      select: { id: true, imageName: true },
      orderBy: { id: 'asc' },
    });

    for (const category of categories) {
      if (isVercelBlobUrl(category.imageName)) {
        console.log(`Already stored in Blob: category ${category.id}`);
        continue;
      }

      const filePath = imageStore.getPath(category.imageName);
      const bytes = await readFile(filePath);
      const extension = path.extname(category.imageName).slice(1).toLowerCase();
      const contentType = Object.keys(CATEGORY_IMAGE_TYPES)
        .find((type) => CATEGORY_IMAGE_TYPES[type] === extension);
      validateCategoryImageBuffer(bytes, contentType);

      if (!apply) {
        console.log(`Would migrate category ${category.id} (${category.imageName})`);
        continue;
      }

      const pathname = `category-images/${category.id}/migration-${randomUUID()}.${extension}`;
      const blob = await put(pathname, bytes, {
        access: 'public',
        addRandomSuffix: false,
        contentType,
      });
      try {
        await prisma.stationCategory.update({
          where: { id: category.id },
          data: { imageName: blob.url },
        });
      } catch (error) {
        try {
          await del(blob.url);
        } catch {
          console.error('Unable to remove an unreferenced migrated category image.');
        }
        throw error;
      }
      console.log(`Migrated category ${category.id}`);
    }

    if (!apply) console.log('Dry run complete; no category records or images were changed.');
  } finally {
    await disconnectPrisma();
  }
}

migrate().catch((error) => {
  console.error('Category image migration failed:', {
    name: typeof error?.name === 'string' ? error.name : 'Error',
    code: typeof error?.code === 'string' ? error.code : undefined,
  });
  process.exitCode = 1;
});
