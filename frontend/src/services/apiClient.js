import axios from 'axios';
import { ACCESS_TOKEN_KEY } from '../utils/authStorage.js';

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '',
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
