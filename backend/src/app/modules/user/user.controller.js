export function createUserController(userService) {
  return {
    getOwnAccount: async (req, res) => {
      const user = await userService.getAccount(req.user.id);
      res.status(200).json({ status: 'success', data: { user } });
    },

    updateOwnAccount: async (req, res) => {
      const user = await userService.updateOwnAccount(req.user.id, req.validatedBody);
      res.status(200).json({ status: 'success', data: { user } });
    },

    listEmployees: async (req, res) => {
      const employees = await userService.listEmployees();
      res.status(200).json({ status: 'success', data: { employees } });
    },

    createEmployee: async (req, res) => {
      const user = await userService.createEmployee(req.validatedBody);
      res.status(201).json({ status: 'success', data: { user } });
    },

    updateEmployee: async (req, res) => {
      const user = await userService.updateEmployee(req.params.id, req.validatedBody);
      res.status(200).json({ status: 'success', data: { user } });
    },

    setEmployeeStatus: async (req, res) => {
      const user = await userService.setEmployeeStatus(
        req.params.id,
        req.validatedBody.status,
      );
      res.status(200).json({ status: 'success', data: { user } });
    },
  };
}
