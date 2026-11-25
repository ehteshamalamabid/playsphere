import { Router } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { validateBody, validateQuery } from '../../middleware/validateRequest.js';
import { createStationController } from './station.controller.js';
import {
  validateStationCreate,
  validateStationFilters,
  validateStationStatus,
  validateStationUpdate,
} from './station.validations.js';

export function createStationRouter(stationService, authenticate) {
  const router = Router();
  const controller = createStationController(stationService);

  router.use(authenticate);
  router.get('/', validateQuery(validateStationFilters), controller.list);
  router.get('/:id', controller.get);
  router.post('/', authorize('OWNER'), validateBody(validateStationCreate), controller.create);
  router.patch(
    '/:id',
    authorize('OWNER'),
    validateBody(validateStationUpdate),
    controller.update,
  );
  router.patch(
    '/:id/status',
    authorize('OWNER'),
    validateBody(validateStationStatus),
    controller.setStatus,
  );

  return router;
}
