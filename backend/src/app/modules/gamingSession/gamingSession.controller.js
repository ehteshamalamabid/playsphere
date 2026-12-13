export function createGamingSessionController(gamingSessionService) {
  return {
    start: async (req, res) => {
      const session = await gamingSessionService.startSession(
        req.user,
        req.validatedBody,
      );
      res.status(201).json({ status: 'success', data: { session } });
    },

    active: async (req, res) => {
      const sessions = await gamingSessionService.listActiveSessions(
        req.validatedQuery,
      );
      res.status(200).json({ status: 'success', data: { sessions } });
    },

    history: async (req, res) => {
      const sessions = await gamingSessionService.listSessionHistory(
        req.validatedQuery,
      );
      res.status(200).json({ status: 'success', data: { sessions } });
    },

    completed: async (req, res) => {
      const result = await gamingSessionService.listCompletedSessions(
        req.user,
        req.validatedQuery,
      );
      res.status(200).json({ status: 'success', data: result });
    },

    get: async (req, res) => {
      const session = await gamingSessionService.getSession(req.params.id);
      res.status(200).json({ status: 'success', data: { session } });
    },

    updateEstimatedEnd: async (req, res) => {
      const session = await gamingSessionService.updateEstimatedEnd(
        req.params.id,
        req.validatedBody,
      );
      res.status(200).json({ status: 'success', data: { session } });
    },

    complete: async (req, res) => {
      const session = await gamingSessionService.completeSession(
        req.user,
        req.params.id,
      );
      res.status(200).json({ status: 'success', data: { session } });
    },
  };
}
