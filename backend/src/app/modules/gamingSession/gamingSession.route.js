import { Router } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { validateBody, validateQuery } from '../../middleware/validateRequest.js';
import { validateId } from '../../utils/requestValidation.js';
import { createGamingSessionController } from './gamingSession.controller.js';
import {
  validateActiveSessionFilters,
  validateCompletedSessionFilters,
  validateEstimateUpdate,
  validateSessionHistoryFilters,
  validateSessionStart,
} from './gamingSession.validations.js';

function validateSessionId(req, res, next) {
  try {
    req.params.id = validateId(req.params.id, 'id');
    return next();
  } catch (error) {
    return next(error);
  }
}

export function createGamingSessionRouter(gamingSessionService, authenticate) {
  const router = Router();
  const controller = createGamingSessionController(gamingSessionService);

  router.use(authenticate, authorize('OWNER', 'EMPLOYEE'));
  router.get(
    '/active',
    validateQuery(validateActiveSessionFilters),
    controller.active,
  );
  router.get(
    '/completed',
    validateQuery(validateCompletedSessionFilters),
    controller.completed,
  );
  router.get(
    '/history',
    validateQuery(validateSessionHistoryFilters),
    controller.history,
  );
  router.post(
    '/',
    validateBody(validateSessionStart),
    controller.start,
  );
  router.get('/:id', validateSessionId, controller.get);
  router.patch(
    '/:id/estimated-end',
    validateSessionId,
    validateBody(validateEstimateUpdate),
    controller.updateEstimatedEnd,
  );
  router.post('/:id/complete', validateSessionId, controller.complete);

  return router;
}
