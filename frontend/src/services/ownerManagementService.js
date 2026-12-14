import { apiClient } from './apiClient.js';
import { readCollection, readEntity } from './apiResponse.js';
import { validateCategoryImageFile } from '../utils/categoryImage.js';
import { normalizeCategoryDescription } from '../utils/categoryDescription.js';
import { ACCESS_TOKEN_KEY } from '../utils/authStorage.js';
import { invalidateDashboardCache } from './dashboardService.js';

export async function getEmployees() {
  const response = await apiClient.get('/api/users/employees');
  return readCollection(response, 'employees', 'employee list');
}

export async function createEmployee({ name, email, password }) {
  const response = await apiClient.post('/api/users/employees', { name, email, password });
  const employee = readEntity(response, 'user', 'employee');
  invalidateDashboardCache('employees');
  return employee;
}

export async function updateEmployee(employeeId, { name, email }) {
  const response = await apiClient.patch(`/api/users/employees/${employeeId}`, { name, email });
  const employee = readEntity(response, 'user', 'employee');
  invalidateDashboardCache('employees');
  return employee;
}

export async function setEmployeeStatus(employeeId, status) {
  const response = await apiClient.patch(
    `/api/users/employees/${employeeId}/status`,
    { status },
  );
  const employee = readEntity(response, 'user', 'employee');
  invalidateDashboardCache('employees');
  return employee;
}

export async function getCategories() {
  const response = await apiClient.get('/api/categories');
  return readCollection(response, 'categories', 'category list');
}

export async function createCategory({ name, description, baseHourlyRate }) {
  const response = await apiClient.post('/api/categories', {
    name,
    description: normalizeCategoryDescription(description),
    baseHourlyRate,
  });
  return readEntity(response, 'category', 'category');
}

export async function updateCategory(categoryId, changes) {
  const body = {};
  if (changes.name !== undefined) body.name = changes.name;
  if (changes.baseHourlyRate !== undefined) body.baseHourlyRate = changes.baseHourlyRate;
  if (changes.description !== undefined) {
    body.description = changes.description === null
      ? null
      : normalizeCategoryDescription(changes.description);
  }
  const response = await apiClient.patch(
    `/api/categories/${categoryId}`,
    body,
  );
  return readEntity(response, 'category', 'category');
}

export async function setCategoryActive(categoryId, isActive) {
  const response = await apiClient.patch(
    `/api/categories/${categoryId}/status`,
    { isActive },
  );
  return readEntity(response, 'category', 'category');
}

export async function uploadCategoryImage(categoryId, file) {
  const validationError = validateCategoryImageFile(file);
  if (validationError) throw new Error(validationError);
  if (import.meta.env.PROD) {
    const { uploadPresigned } = await import('@vercel/blob/client');
    const token = sessionStorage.getItem(ACCESS_TOKEN_KEY);
    if (!token) throw new Error('Sign in again before uploading a category image.');
    const extension = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    }[file.type];
    const pathname = `category-images/${categoryId}/${crypto.randomUUID()}.${extension}`;
    const handleUploadPath = `/api/categories/${encodeURIComponent(categoryId)}/image/upload-token`;
    const blob = await uploadPresigned(pathname, file, {
      access: 'public',
      contentType: file.type,
      handleUploadUrl: `${apiClient.defaults.baseURL}${handleUploadPath}`,
      headers: { Authorization: `Bearer ${token}` },
    });
    const response = await apiClient.post(
      `/api/categories/${encodeURIComponent(categoryId)}/image/complete`,
      { pathname: blob.pathname },
    );
    return readEntity(response, 'category', 'category');
  }

  const response = await apiClient.put(`/api/categories/${categoryId}/image`, file, {
    headers: { 'Content-Type': file.type },
  });
  return readEntity(response, 'category', 'category');
}

export async function removeCategoryImage(categoryId) {
  const response = await apiClient.delete(`/api/categories/${categoryId}/image`);
  return readEntity(response, 'category', 'category');
}

export async function getStations() {
  const response = await apiClient.get('/api/stations');
  return readCollection(response, 'stations', 'station list');
}

export async function createStation({
  stationNumber,
  categoryId,
  hourlyRateOverride,
}) {
  const body = { stationNumber, categoryId };
  if (hourlyRateOverride !== undefined) body.hourlyRateOverride = hourlyRateOverride;
  const response = await apiClient.post('/api/stations', body);
  return readEntity(response, 'station', 'station');
}

export async function updateStation(stationId, changes) {
  const body = {};
  if (changes.stationNumber !== undefined) body.stationNumber = changes.stationNumber;
  if (changes.categoryId !== undefined) body.categoryId = changes.categoryId;
  if (changes.hourlyRateOverride !== undefined) {
    body.hourlyRateOverride = changes.hourlyRateOverride;
  }
  const response = await apiClient.patch(`/api/stations/${stationId}`, body);
  return readEntity(response, 'station', 'station');
}

export async function getReservations() {
  const response = await apiClient.get('/api/reservations');
  return readCollection(response, 'reservations', 'reservation list');
}

export async function cancelReservation(reservationId) {
  const response = await apiClient.post(`/api/reservations/${reservationId}/cancel`);
  return readEntity(response, 'reservation', 'reservation');
}
