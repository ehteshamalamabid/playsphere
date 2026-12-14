import { del, head, issueSignedToken } from '@vercel/blob';
import { handleUploadPresigned } from '@vercel/blob/client';
import { CATEGORY_IMAGE_TYPES, MAX_CATEGORY_IMAGE_BYTES, validateCategoryImageBuffer, isVercelBlobUrl } from './stationCategory.images.js';
import { assertBlobStorageConfigured, removeStoredCategoryImage } from './stationCategory.blob.js';
import { HttpError } from '../../utils/httpError.js';

const imageTypesByExtension = Object.fromEntries(
  Object.entries(CATEGORY_IMAGE_TYPES).map(([type, extension]) => [extension, type]),
);
const uuidFileName = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:jpg|png|webp)$/i;
const CATEGORY_IMAGE_UPLOAD_TTL_MS = 5 * 60 * 1000;

function categoryImagePath(categoryId, pathname) {
  const prefix = `category-images/${categoryId}/`;
  const fileName = typeof pathname === 'string' && pathname.startsWith(prefix)
    ? pathname.slice(prefix.length)
    : '';
  if (!uuidFileName.test(fileName)) {
    throw new HttpError(400, 'Category image upload path is invalid');
  }
  const extension = fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase();
  return { pathname, contentType: imageTypesByExtension[extension] };
}

async function readBlobImage(url) {
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new HttpError(502, 'Uploaded category image could not be verified');
  }
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_CATEGORY_IMAGE_BYTES) {
    throw new HttpError(413, 'Category images must be 5 MB or smaller');
  }

  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_CATEGORY_IMAGE_BYTES) {
      await reader.cancel();
      throw new HttpError(413, 'Category images must be 5 MB or smaller');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, totalBytes);
}

function logImageCleanupError(message, error) {
  console.error(message, {
    name: typeof error?.name === 'string' ? error.name : 'Error',
    code: typeof error?.code === 'string' ? error.code : undefined,
  });
}

export function createStationCategoryController(categoryService, blobClient = {}) {
  const presignedUploadHandler = blobClient.handleUploadPresigned ?? handleUploadPresigned;
  const signedTokenIssuer = blobClient.issueSignedToken ?? issueSignedToken;

  return {
    create: async (req, res) => {
      const category = await categoryService.createCategory(req.validatedBody);
      res.status(201).json({ status: 'success', data: { category } });
    },

    list: async (req, res) => {
      const categories = await categoryService.getCategories(req.validatedQuery);
      res.status(200).json({ status: 'success', data: { categories } });
    },

    get: async (req, res) => {
      const category = await categoryService.getCategory(req.params.id);
      res.status(200).json({ status: 'success', data: { category } });
    },

    update: async (req, res) => {
      const category = await categoryService.updateCategory(
        req.params.id,
        req.validatedBody,
      );
      res.status(200).json({ status: 'success', data: { category } });
    },

    setActive: async (req, res) => {
      const category = await categoryService.setCategoryActive(
        req.params.id,
        req.validatedBody.isActive,
      );
      res.status(200).json({ status: 'success', data: { category } });
    },

    image: async (req, res, next) => {
      const imageName = await categoryService.getCategoryImageName(req.params.id);
      if (isVercelBlobUrl(imageName)) {
        res.redirect(302, imageName);
        return;
      }
      const imagePath = req.imageStore.getPath(imageName);
      res.sendFile(imagePath, {
        headers: {
          'Cache-Control': 'private, max-age=300',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
        },
      }, (error) => {
        if (error) next(error);
      });
    },

    uploadImage: async (req, res, next) => {
      if (process.env.NODE_ENV === 'production') {
        next(new HttpError(409, 'Use the authorized direct image upload in production'));
        return;
      }
      const contentType = req.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
      const imageName = await req.imageStore.save(req.body, contentType);
      let result;
      try {
        result = await categoryService.setCategoryImage(
          req.params.id,
          imageName,
        );
      } catch (error) {
        try {
          await req.imageStore.remove(imageName);
        } catch (cleanupError) {
          console.error('Unable to clean up an unreferenced station category image:', cleanupError);
        }
        next(error);
        return;
      }
      if (result.previousImageName) {
        try {
          await removeStoredCategoryImage(result.previousImageName, req.imageStore);
        } catch (error) {
          logImageCleanupError('Unable to remove a replaced station category image:', error);
        }
      }
      res.status(200).json({ status: 'success', data: { category: result.category } });
    },

    uploadToken: async (req, res) => {
      assertBlobStorageConfigured({ requireWebhookPublicKey: true });
      const response = await presignedUploadHandler({
        request: req,
        body: req.body,
        webhookPublicKey: process.env.BLOB_WEBHOOK_PUBLIC_KEY,
        getSignedToken: async (pathname, _clientPayload, multipart) => {
          if (multipart) {
            throw new HttpError(413, 'Category images must be uploaded as a single file of 5 MB or smaller');
          }
          const { pathname: safePath, contentType } = categoryImagePath(req.params.id, pathname);
          await categoryService.getCategory(req.params.id);
          const validUntil = Date.now() + CATEGORY_IMAGE_UPLOAD_TTL_MS;
          const allowedContentTypes = [contentType];
          const token = await signedTokenIssuer({
            pathname: safePath,
            operations: ['put'],
            allowedContentTypes,
            maximumSizeInBytes: MAX_CATEGORY_IMAGE_BYTES,
            validUntil,
          });
          return {
            token,
            urlOptions: {
              allowedContentTypes,
              maximumSizeInBytes: MAX_CATEGORY_IMAGE_BYTES,
              validUntil,
              addRandomSuffix: false,
              allowOverwrite: false,
              tokenPayload: JSON.stringify({ categoryId: req.params.id, pathname: safePath }),
            },
          };
        },
      });
      res.status(200).json(response);
    },

    completeBlobUpload: async (req, res) => {
      assertBlobStorageConfigured();
      const { pathname } = categoryImagePath(req.params.id, req.body?.pathname);
      let blob;
      let persisted = false;
      try {
        blob = await head(pathname);
        if (
          blob.pathname !== pathname ||
          !isVercelBlobUrl(blob.url) ||
          blob.size <= 0 ||
          blob.size > MAX_CATEGORY_IMAGE_BYTES ||
          blob.contentType !== categoryImagePath(req.params.id, blob.pathname).contentType
        ) {
          throw new HttpError(415, 'Uploaded category image is not a supported image');
        }
        const bytes = await readBlobImage(blob.url);
        validateCategoryImageBuffer(bytes, blob.contentType);
        const result = await categoryService.setCategoryImage(req.params.id, blob.url);
        persisted = true;
        if (result.previousImageName && result.previousImageName !== blob.url) {
          try {
            await removeStoredCategoryImage(result.previousImageName, req.imageStore);
          } catch (error) {
            logImageCleanupError('Unable to remove a replaced station category image:', error);
          }
        }
        res.status(200).json({ status: 'success', data: { category: result.category } });
      } catch (error) {
        if (blob?.url && !persisted) {
          try {
            await del(blob.url);
          } catch (cleanupError) {
            logImageCleanupError('Unable to clean up an unreferenced station category image:', cleanupError);
          }
        }
        throw error;
      }
    },

    removeImage: async (req, res) => {
      if (process.env.NODE_ENV === 'production') assertBlobStorageConfigured();
      const result = await categoryService.clearCategoryImage(req.params.id);
      if (result.previousImageName) {
        try {
          await removeStoredCategoryImage(result.previousImageName, req.imageStore);
        } catch (error) {
          logImageCleanupError('Unable to remove a cleared station category image:', error);
        }
      }
      res.status(200).json({ status: 'success', data: { category: result.category } });
    },
  };
}
