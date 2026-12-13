import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError } from '../../utils/httpError.js';

export const MAX_CATEGORY_IMAGE_BYTES = 5 * 1024 * 1024;

export const CATEGORY_IMAGE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const imageNamePattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:jpg|png|webp)$/;
const defaultDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../uploads/category-images',
);

export function detectCategoryImageType(buffer) {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    buffer.subarray(-8, -4).toString('ascii') === 'IEND'
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 4 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff &&
    buffer[buffer.length - 2] === 0xff &&
    buffer[buffer.length - 1] === 0xd9
  ) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP' &&
    buffer.readUInt32LE(4) + 8 === buffer.length
  ) {
    return 'image/webp';
  }
  return null;
}

export function validateCategoryImageBuffer(buffer, contentType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new HttpError(400, 'An image file is required');
  }
  if (buffer.length > MAX_CATEGORY_IMAGE_BYTES) {
    throw new HttpError(413, 'Category images must be 5 MB or smaller');
  }
  if (!Object.hasOwn(CATEGORY_IMAGE_TYPES, contentType)) {
    throw new HttpError(415, 'Use a JPEG, PNG, or WebP image');
  }
  if (detectCategoryImageType(buffer) !== contentType) {
    throw new HttpError(415, 'The image content does not match its supported format');
  }
}

export function isVercelBlobUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      url.hostname.endsWith('.public.blob.vercel-storage.com') &&
      !url.username &&
      !url.password;
  } catch {
    return false;
  }
}

function requireSafeImageName(imageName) {
  if (typeof imageName !== 'string' || !imageNamePattern.test(imageName)) {
    throw new HttpError(404, 'Category image not found');
  }
  return imageName;
}

export function createCategoryImageStore(directory = defaultDirectory) {
  return {
    async save(buffer, contentType) {
      validateCategoryImageBuffer(buffer, contentType);

      await mkdir(directory, { recursive: true });
      const imageName = `${randomUUID()}.${CATEGORY_IMAGE_TYPES[contentType]}`;
      await writeFile(path.join(directory, imageName), buffer, { flag: 'wx' });
      return imageName;
    },

    async remove(imageName) {
      if (!imageName) return;
      const safeName = requireSafeImageName(imageName);
      try {
        await unlink(path.join(directory, safeName));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    },

    getPath(imageName) {
      return path.join(directory, requireSafeImageName(imageName));
    },
  };
}
