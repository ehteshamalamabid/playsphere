import { Router } from 'express';
import { createUserController } from '../controllers/userController.js';
import { authorize } from '../middleware/authorize.js';
import { validateBody } from '../middleware/validateRequest.js';
import {
  validateAccountStatus,
  validateAccountUpdate,
  validateEmployeeCreation,
} from '../middleware/authValidation.js';

export function createUserRouter(userService, authenticate) {
  const router = Router();
  const controller = createUserController(userService);

  router.use(authenticate);
  router.get('/me', controller.getOwnAccount);
  router.patch(
    '/me',
    validateBody((body) => validateAccountUpdate(body, { requireCurrentPassword: true })),
    controller.updateOwnAccount,
  );

  router.get('/employees', authorize('OWNER'), controller.listEmployees);
  router.post(
    '/employees',
    authorize('OWNER'),
    validateBody(validateEmployeeCreation),
    controller.createEmployee,
  );
  router.patch(
    '/employees/:id',
    authorize('OWNER'),
    validateBody((body) => validateAccountUpdate(body)),
    controller.updateEmployee,
  );
  router.patch(
    '/employees/:id/status',
    authorize('OWNER'),
    validateBody(validateAccountStatus),
    controller.setEmployeeStatus,
  );

  return router;
}
