export function createPaymentController(paymentService) {
  return {
    createHold: async (req, res) => {
      const hold = await paymentService.createHold(
        req.user,
        req.validatedBody,
        { requestKey: req.bookingRequestKey },
      );
      res.status(201).json({ status: 'success', data: { hold } });
    },
    getHold: async (req, res) => {
      const hold = await paymentService.getHold(req.user, req.params.holdId);
      res.status(200).json({ status: 'success', data: { hold } });
    },
    list: async (req, res) => {
      const payments = await paymentService.listPayments(req.user, req.validatedQuery);
      res.status(200).json({ status: 'success', data: { payments } });
    },
    get: async (req, res) => {
      const payment = await paymentService.getPayment(req.user, req.params.id);
      res.status(200).json({ status: 'success', data: { payment } });
    },
    manual: async (req, res) => {
      const payment = await paymentService.recordManualPayment(req.user, req.validatedBody);
      res.status(201).json({ status: 'success', data: { payment } });
    },
    customerLookup: async (req, res) => {
      const records = await paymentService.lookupCustomerPayments(
        req.user,
        req.validatedBody,
      );
      res.status(200).json({ status: 'success', data: { records } });
    },
    submitHoldPayment: async (req, res) => {
      const payment = await paymentService.submitHoldPayment(
        req.user,
        req.params.holdId,
        req.validatedBody,
      );
      res.status(201).json({ status: 'success', data: { payment } });
    },
    verifyHoldPayment: async (req, res) => {
      const payment = await paymentService.verifyHoldPayment(
        req.user,
        req.params.holdId,
        req.params.paymentId,
        req.validatedBody,
      );
      res.status(200).json({ status: 'success', data: { payment } });
    },
    verifyPayment: async (req, res) => {
      const payment = await paymentService.verifyPayment(
        req.user,
        req.params.id,
        req.validatedBody,
      );
      res.status(200).json({ status: 'success', data: { payment } });
    },
    applyLatePayment: async (req, res) => {
      const payment = await paymentService.applyLatePayment(
        req.user,
        req.params.paymentId,
        req.validatedBody,
      );
      res.status(200).json({ status: 'success', data: { payment } });
    },
    consentLatePayment: async (req, res) => {
      const consent = await paymentService.consentLatePayment(
        req.user,
        req.params.paymentId,
        req.validatedBody,
      );
      res.status(201).json({ status: 'success', data: { consent } });
    },
    reservationHistory: async (req, res) => {
      const history = await paymentService.reservationHistory(req.user, req.params.id);
      res.status(200).json({ status: 'success', data: history });
    },
    sessionHistory: async (req, res) => {
      const history = await paymentService.sessionHistory(req.user, req.params.id);
      res.status(200).json({ status: 'success', data: history });
    },
    outstanding: async (req, res) => {
      const result = await paymentService.outstanding(req.user, { reservationId: req.params.id });
      res.status(200).json({ status: 'success', data: result });
    },
    sessionOutstanding: async (req, res) => {
      const result = await paymentService.outstanding(req.user, { sessionId: req.params.id });
      res.status(200).json({ status: 'success', data: result });
    },
    refund: async (req, res) => {
      const refund = await paymentService.processRefund(
        req.user,
        req.params.paymentId,
        req.validatedBody,
      );
      res.status(201).json({ status: 'success', data: { refund } });
    },
    refunds: async (req, res) => {
      const refunds = await paymentService.refundHistory(req.user);
      res.status(200).json({ status: 'success', data: { refunds } });
    },
    pending: async (req, res) => {
      const payments = await paymentService.pendingVerifications(req.user);
      res.status(200).json({ status: 'success', data: { payments } });
    },
    pendingCount: async (req, res) => {
      const count = await paymentService.pendingVerificationCount(req.user);
      res.status(200).json({ status: 'success', data: { count } });
    },
    expireHolds: async (req, res) => {
      const result = await paymentService.expireHolds();
      res.status(200).json({ status: 'success', data: result });
    },
  };
}
