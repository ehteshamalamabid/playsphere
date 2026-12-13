export function createCustomerLookupController(customerLookupService) {
  return {
    search: async (req, res) => {
      const results = await customerLookupService.search(req.validatedQuery, req.user);
      res.status(200).json({ status: 'success', data: { customers: results } });
    },
  };
}
