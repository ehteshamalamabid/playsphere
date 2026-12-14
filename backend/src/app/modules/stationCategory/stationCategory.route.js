import { Router } from 'express';
import express from 'express';
import { authorize } from '../../middleware/authorize.js';
import { validateBody, validateQuery } from '../../middleware/validateRequest.js';
import { createStationCategoryController } from './stationCategory.controller.js';
import { createCategoryImageStore, MAX_CATEGORY_IMAGE_BYTES } from './stationCategory.images.js';
import {
  validateCategoryCreate,
  validateCategoryFilters,
  validateCategoryStatus,
  validateCategoryUpdate,
} from './stationCategory.validations.js';

export function createStationCategoryRouter(categoryService, authenticate, options = {}) {
  const router = Router();
  const controller = createStationCategoryController(categoryService, options.blobClient);
  const imageStore = createCategoryImageStore(options.imageDirectory);

  router.use(authenticate);
  router.use((req, res, next) => {
    req.imageStore = imageStore;
    next();
  });
  router.get('/', validateQuery(validateCategoryFilters), controller.list);
  router.get('/:id/image', controller.image);
  if (process.env.NODE_ENV !== 'production') {
    router.put(
      '/:id/image',
      authorize('OWNER'),
      express.raw({ type: () => true, limit: MAX_CATEGORY_IMAGE_BYTES }),
      controller.uploadImage,
    );
  }
  router.post(
    '/:id/image/upload-token',
    authorize('OWNER'),
    controller.uploadToken,
  );
  router.post(
    '/:id/image/complete',
    authorize('OWNER'),
    controller.completeBlobUpload,
  );
  router.delete('/:id/image', authorize('OWNER'), controller.removeImage);
  router.get('/:id', controller.get);
  router.post(
    '/',
    authorize('OWNER'),
    validateBody(validateCategoryCreate),
    controller.create,
  );
  router.patch(
    '/:id',
    authorize('OWNER'),
    validateBody(validateCategoryUpdate),
    controller.update,
  );
  router.patch(
    '/:id/status',
    authorize('OWNER'),
    validateBody(validateCategoryStatus),
    controller.setActive,
  );

  return router;
}
