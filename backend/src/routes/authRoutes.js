import { Router } from 'express';
import { createAuthController } from '../controllers/authController.js';
import { validateBody } from '../middleware/validateRequest.js';
import { validateLogin, validateRegistration } from '../middleware/authValidation.js';

export function createAuthRouter(authService) {
  const router = Router();
  const controller = createAuthController(authService);

  router.post('/register', validateBody(validateRegistration), controller.register);
  router.post('/login', validateBody(validateLogin), controller.login);

  return router;
}
