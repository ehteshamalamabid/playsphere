import { Router } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { validateBody, validateQuery } from '../../middleware/validateRequest.js';
import { createStationCategoryController } from './stationCategory.controller.js';
import {
  validateCategoryCreate,
  validateCategoryFilters,
  validateCategoryStatus,
  validateCategoryUpdate,
} from './stationCategory.validations.js';

export function createStationCategoryRouter(categoryService, authenticate) {
  const router = Router();
  const controller = createStationCategoryController(categoryService);

  router.use(authenticate);
  router.get('/', validateQuery(validateCategoryFilters), controller.list);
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
