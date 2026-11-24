import { Router } from 'express';

const router = Router();

router.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'PlaySphere API',
  });
});

export default router;
