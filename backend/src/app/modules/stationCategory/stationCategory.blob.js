import { del } from '@vercel/blob';
import { HttpError } from '../../utils/httpError.js';
import { isVercelBlobUrl } from './stationCategory.images.js';

export function hasBlobStorageConfiguration(environment = process.env) {
  const oidcConfigured = Boolean(
    environment.VERCEL_OIDC_TOKEN && environment.BLOB_STORE_ID,
  );
  return oidcConfigured || Boolean(environment.BLOB_READ_WRITE_TOKEN);
}

export function assertBlobStorageConfigured({ requireWebhookPublicKey = false } = {}) {
  if (!hasBlobStorageConfiguration()) {
    throw new HttpError(
      503,
      'Category image storage is not configured; connect a Vercel Blob store or configure BLOB_READ_WRITE_TOKEN',
      undefined,
      { exposeMessage: true },
    );
  }
  if (requireWebhookPublicKey && !process.env.BLOB_WEBHOOK_PUBLIC_KEY) {
    throw new HttpError(
      503,
      'Presigned category image uploads require BLOB_WEBHOOK_PUBLIC_KEY from the Vercel Blob store connection',
      undefined,
      { exposeMessage: true },
    );
  }
}

export async function removeStoredCategoryImage(imageName, imageStore) {
  if (!imageName) return;
  if (isVercelBlobUrl(imageName)) {
    assertBlobStorageConfigured();
    await del(imageName);
    return;
  }
  await imageStore.remove(imageName);
}
