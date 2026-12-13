import { Router } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { validateQuery } from '../../middleware/validateRequest.js';
import { createCustomerLookupController } from './customerLookup.controller.js';
import { validateCustomerSearch } from './customerLookup.validations.js';

export function createCustomerLookupRouter(customerLookupService, authenticate) {
  const router = Router();
  const controller = createCustomerLookupController(customerLookupService);
  router.use(authenticate, authorize('OWNER', 'EMPLOYEE'));
  router.get('/search', validateQuery(validateCustomerSearch), controller.search);
  return router;
}
