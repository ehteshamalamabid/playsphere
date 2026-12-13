import { Router } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { validateQuery } from '../../middleware/validateRequest.js';
import { createSalesReportController } from './salesReport.controller.js';
import {
  validateCategoryRevenueQuery,
  validateSalesReportQuery,
} from './salesReport.validations.js';

export function createSalesReportRouter(salesReportService, authenticate) {
  const router = Router();
  const controller = createSalesReportController(salesReportService);

  router.use(authenticate);
  router.get('/sales', authorize('OWNER'), validateQuery(validateSalesReportQuery), controller.sales);
  router.get(
    '/category-revenue',
    authorize('OWNER'),
    validateQuery(validateCategoryRevenueQuery),
    controller.categoryRevenue,
  );
  return router;
}
