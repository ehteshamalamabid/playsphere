import { Router } from 'express';
import { createAuthController } from './auth.controller.js';
import { validateBody } from '../../middleware/validateRequest.js';
import { validateLogin, validateRegistration } from './auth.validations.js';

export function createAuthRouter(authService) {
  const router = Router();
  const controller = createAuthController(authService);

  router.post('/register', validateBody(validateRegistration), controller.register);
  router.post('/login', validateBody(validateLogin), controller.login);

  return router;
}
