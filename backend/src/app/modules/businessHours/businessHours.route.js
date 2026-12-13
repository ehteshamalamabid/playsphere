import { Router } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { validateBody } from '../../middleware/validateRequest.js';
import { validateBusinessHoursInput } from '../../lib/businessHours.js';

export function createBusinessHoursRouter(service, authenticate) {
  const router = Router();
  router.use(authenticate);
  router.get('/', async (req, res) => {
    const businessHours = await service.get();
    res.status(200).json({ status: 'success', data: { businessHours } });
  });
  router.put('/', authorize('OWNER'), validateBody(validateBusinessHoursInput), async (req, res) => {
    const businessHours = await service.save(req.validatedBody);
    res.status(200).json({ status: 'success', data: { businessHours } });
  });
  return router;
}
