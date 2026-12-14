export function createSalesReportController(salesReportService) {
  return {
    sales: async (req, res) => {
      const report = await salesReportService.getSalesReport(req.validatedQuery.period);
      res.status(200).json({ status: 'success', data: { report } });
    },
    operations: async (req, res) => {
      const report = await salesReportService.getOperationalReport(req.validatedQuery.range);
      res.status(200).json({ status: 'success', data: { report } });
    },
    categoryRevenue: async (req, res) => {
      const report = await salesReportService.getCategoryRevenue(req.validatedQuery.range);
      res.status(200).json({ status: 'success', data: { report } });
    },
  };
}
