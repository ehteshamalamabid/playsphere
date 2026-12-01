import { Router } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { validateBody, validateQuery } from '../../middleware/validateRequest.js';
import { createReservationController } from './reservation.controller.js';
import {
  validateAvailabilityQuery,
  validateReservationCreate,
  validateReservationFilters,
} from './reservation.validations.js';

function validateCreateBody(req, res, next) {
  return validateBody((body) => validateReservationCreate(body, req.user.role))(
    req,
    res,
    next,
  );
}

export function createReservationRouter(reservationService, authenticate) {
  const router = Router();
  const controller = createReservationController(reservationService);

  router.use(authenticate);
  router.get(
    '/availability',
    validateQuery(validateAvailabilityQuery),
    controller.availability,
  );
  router.get('/', validateQuery(validateReservationFilters), controller.list);
  router.post(
    '/',
    authorize('EMPLOYEE', 'OWNER'),
    validateCreateBody,
    controller.create,
  );
  router.get('/:id', controller.get);
  router.post(
    '/:id/cancel',
    authorize('CUSTOMER', 'EMPLOYEE', 'OWNER'),
    controller.cancel,
  );
  router.post(
    '/:id/no-show',
    authorize('EMPLOYEE', 'OWNER'),
    controller.markNoShow,
  );

  return router;
}
