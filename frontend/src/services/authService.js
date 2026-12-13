import { apiClient } from './apiClient.js';

const roles = ['OWNER', 'EMPLOYEE', 'CUSTOMER'];

function validateUser(user) {
  if (
    !user ||
    typeof user.id !== 'string' ||
    typeof user.name !== 'string' ||
    typeof user.email !== 'string' ||
    !roles.includes(user.role) ||
    user.status !== 'ACTIVE'
  ) {
    throw new Error('The API returned an invalid or inactive user account.');
  }
  return user;
}

export async function login(credentials) {
  const { data } = await apiClient.post('/api/auth/login', credentials);
  const result = data?.data;

  if (data?.status !== 'success' || typeof result?.token !== 'string') {
    throw new Error('The API returned an invalid login response.');
  }

  return {
    token: result.token,
    user: validateUser(result.user),
  };
}

export async function registerCustomer(details) {
  const { data } = await apiClient.post('/api/auth/register', details);
  const result = data?.data;

  if (data?.status !== 'success') {
    throw new Error('The API returned an invalid registration response.');
  }

  const user = validateUser(result?.user);
  if (user.role !== 'CUSTOMER') {
    throw new Error('The API returned an invalid customer registration response.');
  }

  return user;
}

export async function getCurrentUser() {
  const { data } = await apiClient.get('/api/users/me');
  if (data?.status !== 'success') {
    throw new Error('The API returned an invalid account response.');
  }
  return validateUser(data?.data?.user);
}

export async function updateOwnAccount(details) {
  const { data } = await apiClient.patch('/api/users/me', details);
  if (data?.status !== 'success') {
    throw new Error('The API returned an invalid account update response.');
  }
  return validateUser(data?.data?.user);
}
