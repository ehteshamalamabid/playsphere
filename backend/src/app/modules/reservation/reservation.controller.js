export function createReservationController(reservationService) {
  return {
    create: async (req, res) => {
      const reservation = await reservationService.createReservation(
        req.user,
        req.validatedBody,
      );
      res.status(201).json({ status: 'success', data: { reservation } });
    },

    list: async (req, res) => {
      const reservations = await reservationService.listReservations(
        req.user,
        req.validatedQuery,
      );
      res.status(200).json({ status: 'success', data: { reservations } });
    },

    get: async (req, res) => {
      const reservation = await reservationService.getReservation(req.user, req.params.id);
      res.status(200).json({ status: 'success', data: { reservation } });
    },

    availability: async (req, res) => {
      const result = await reservationService.checkAvailability(req.validatedQuery);
      res.status(200).json({ status: 'success', data: result });
    },

    cancel: async (req, res) => {
      const reservation = await reservationService.cancelReservation(
        req.user,
        req.params.id,
      );
      res.status(200).json({ status: 'success', data: { reservation } });
    },

    markNoShow: async (req, res) => {
      const reservation = await reservationService.markNoShow(
        req.user,
        req.params.id,
      );
      res.status(200).json({ status: 'success', data: { reservation } });
    },
  };
}
