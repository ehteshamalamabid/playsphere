import { HttpError } from '../../utils/httpError.js';

export function validateSalesReportQuery(query) {
  const unknown = Object.keys(query).find((key) => key !== 'period');
  if (unknown) throw new HttpError(400, `Unexpected query parameter: ${unknown}`);
  const period = query.period ?? 'weekly';
  if (!['daily', 'weekly', 'monthly'].includes(period)) {
    throw new HttpError(400, 'period must be daily, weekly, or monthly');
  }
  return { period };
}

export function validateCategoryRevenueQuery(query) {
  const unknown = Object.keys(query).find((key) => key !== 'range');
  if (unknown) throw new HttpError(400, `Unexpected query parameter: ${unknown}`);
  const range = query.range ?? '30';
  if (!['7', '30', '90', 'all'].includes(range)) {
    throw new HttpError(400, 'range must be 7, 30, 90, or all');
  }
  return { range };
}

export function validateOperationalReportQuery(query) {
  const unknown = Object.keys(query).find((key) => key !== 'range');
  if (unknown) throw new HttpError(400, `Unexpected query parameter: ${unknown}`);
  const range = query.range ?? '30';
  if (!['7', '30', '90', 'all'].includes(range)) {
    throw new HttpError(400, 'range must be 7, 30, 90, or all');
  }
  return { range };
}
