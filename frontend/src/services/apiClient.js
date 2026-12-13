import axios from 'axios';
import { ACCESS_TOKEN_KEY } from '../utils/authStorage.js';

const configuredApiUrl = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL;

if (import.meta.env.PROD && !configuredApiUrl) {
  throw new Error('VITE_API_URL must be configured for production builds');
}

if (import.meta.env.PROD) {
  let productionApiUrl;
  try {
    productionApiUrl = new URL(configuredApiUrl);
  } catch {
    throw new Error('VITE_API_URL must be an absolute HTTPS API URL in production');
  }
  if (
    productionApiUrl.protocol !== 'https:' ||
    ['localhost', '127.0.0.1', '[::1]'].includes(productionApiUrl.hostname)
  ) {
    throw new Error('VITE_API_URL must point to the deployed HTTPS API in production');
  }
}

export const apiClient = axios.create({
  baseURL: configuredApiUrl?.replace(/\/+$/, '') || '',
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = sessionStorage.getItem(ACCESS_TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.data?.message) {
      error.userMessage = error.response.data.message;
    } else if (error.request) {
      error.userMessage = 'Unable to reach PlaySphere. Check the API connection and try again.';
    } else {
      error.userMessage = error.message || 'The request could not be completed.';
    }
    return Promise.reject(error);
  },
);
