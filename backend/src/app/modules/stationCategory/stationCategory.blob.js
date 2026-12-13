import { del } from '@vercel/blob';
import { HttpError } from '../../utils/httpError.js';
import { isVercelBlobUrl } from './stationCategory.images.js';

export function assertBlobStorageConfigured() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new HttpError(
      503,
      'Category image storage is not configured; set BLOB_READ_WRITE_TOKEN',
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
