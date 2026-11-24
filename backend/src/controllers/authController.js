export function createAuthController(authService) {
  return {
    register: async (req, res) => {
      const result = await authService.registerCustomer(req.validatedBody);
      res.status(201).json({ status: 'success', data: result });
    },

    login: async (req, res) => {
      const result = await authService.login(req.validatedBody);
      res.status(200).json({ status: 'success', data: result });
    },
  };
}
