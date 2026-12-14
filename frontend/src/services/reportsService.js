import { apiClient } from './apiClient.js';
import { readEntity } from './apiResponse.js';

export async function getSalesReport(period) {
  const response = await apiClient.get('/api/reports/sales', { params: { period } });
  return readEntity(response, 'report', 'sales report');
}

export async function getOperationalReport(range) {
  const response = await apiClient.get('/api/reports/operations', { params: { range } });
  return readEntity(response, 'report', 'operational report');
}

export async function getCategoryRevenueReport(range) {
  const response = await apiClient.get('/api/reports/category-revenue', { params: { range } });
  return readEntity(response, 'report', 'category revenue report');
}
