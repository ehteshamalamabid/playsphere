import { Router } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { validateBody, validateQuery } from '../../middleware/validateRequest.js';
import { validateId } from '../../utils/requestValidation.js';
import { HttpError } from '../../utils/httpError.js';
import { createPaymentController } from './payment.controller.js';
import {
  validateManualPayment,
  validateOnlineReference,
  validateLatePaymentApplication,
  validateLatePaymentConsent,
  validateRefund,
  validateVerifyPayment,
  validateCustomerPaymentLookup,
  validatePaymentListFilters,
} from './payment.validations.js';
import { validateReservationCreate } from '../reservation/reservation.validations.js';

function validateParam(name) {
  return (req, res, next) => {
    try {
      req.params[name] = validateId(req.params[name], name);
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function createPaymentRouter(paymentService, authenticate) {
  const router = Router();
  const controller = createPaymentController(paymentService);
  router.use(authenticate);

  function validateHoldBody(req, res, next) {
    return validateBody((body) => validateReservationCreate(body, req.user.role))(req, res, next);
  }

  function validateHoldRequestKey(req, res, next) {
    const requestKey = req.get('idempotency-key');
    if (requestKey === undefined) {
      next();
      return;
    }
    if (requestKey.trim().length < 20 || requestKey.trim().length > 100) {
      next(new HttpError(400, 'Idempotency-Key must be between 20 and 100 characters'));
      return;
    }
    req.bookingRequestKey = requestKey.trim();
    next();
  }

  router.get('/', validateQuery(validatePaymentListFilters), controller.list);
  router.get('/pending-verifications/count', authorize('OWNER', 'EMPLOYEE'), controller.pendingCount);
  router.get('/pending-verifications', authorize('OWNER', 'EMPLOYEE'), controller.pending);
  router.post('/expire-holds', authorize('OWNER', 'EMPLOYEE'), controller.expireHolds);
  router.get('/refunds', authorize('OWNER', 'EMPLOYEE'), controller.refunds);
  router.post(
    '/holds',
    authorize('CUSTOMER', 'EMPLOYEE', 'OWNER'),
    validateHoldRequestKey,
    validateHoldBody,
    controller.createHold,
  );
  router.get('/holds/:holdId', validateParam('holdId'), controller.getHold);

  router.post('/manual', authorize('OWNER', 'EMPLOYEE'), validateBody(validateManualPayment), controller.manual);
  router.post(
    '/customer-lookup',
    authorize('OWNER', 'EMPLOYEE'),
    validateBody(validateCustomerPaymentLookup),
    controller.customerLookup,
  );
  router.post('/hold/:holdId/payment', authorize('CUSTOMER', 'OWNER', 'EMPLOYEE'), validateParam('holdId'), validateBody(validateOnlineReference), controller.submitHoldPayment);
  router.post('/holds/:holdId/payments/:paymentId/verify', authorize('OWNER', 'EMPLOYEE'), validateParam('holdId'), validateParam('paymentId'), validateBody(validateVerifyPayment), controller.verifyHoldPayment);
  router.post('/:paymentId/apply-late', authorize('OWNER', 'EMPLOYEE'), validateParam('paymentId'), validateBody(validateLatePaymentApplication), controller.applyLatePayment);
  router.post('/:paymentId/consent-late-application', authorize('CUSTOMER'), validateParam('paymentId'), validateBody(validateLatePaymentConsent), controller.consentLatePayment);
  router.post('/:id/verify', authorize('OWNER', 'EMPLOYEE'), validateParam('id'), validateBody(validateVerifyPayment), controller.verifyPayment);
  router.post('/:paymentId/refund', authorize('OWNER', 'EMPLOYEE'), validateParam('paymentId'), validateBody(validateRefund), controller.refund);

  router.get('/reservation/:id', validateParam('id'), controller.reservationHistory);
  router.get('/session/:id', validateParam('id'), controller.sessionHistory);
  router.get('/session/:id/outstanding', validateParam('id'), controller.sessionOutstanding);
  router.get('/reservation/:id/outstanding', validateParam('id'), controller.outstanding);

  router.get('/:id', validateParam('id'), controller.get);
  return router;
}
