import app from './app.js';
import { env } from './app/config/env.js';
import { prisma } from './app/lib/prisma.js';
import { createPaymentService } from './app/modules/payment/payment.services.js';

app.listen(env.port, () => {
  console.log(`PlaySphere API listening on http://localhost:${env.port}`);
});

const paymentService = createPaymentService(prisma);
const holdCleanup = setInterval(() => {
  paymentService.isSchemaReady()
    .then((ready) => ready ? paymentService.expireHolds() : null)
    .catch((error) => {
      console.error('Reservation hold cleanup failed:', error?.message || error);
    });
}, 10 * 1000);
holdCleanup.unref();
