import { apiClient } from './apiClient.js';
import { readEntity } from './apiResponse.js';

export async function getBusinessHours() {
  const response = await apiClient.get('/api/settings/business-hours');
  if (response.data?.status !== 'success') {
    throw new Error('The API returned an invalid business-hours response.');
  }
  return response.data.data?.businessHours ?? null;
}

export async function saveBusinessHours(hours) {
  const response = await apiClient.put('/api/settings/business-hours', hours);
  return readEntity(response, 'businessHours', 'business-hours settings');
}
