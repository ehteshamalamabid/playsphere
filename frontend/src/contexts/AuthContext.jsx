import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getCurrentUser, login as loginRequest, updateOwnAccount as updateAccountRequest } from '../services/authService.js';
import { ACCESS_TOKEN_KEY } from '../utils/authStorage.js';
import { getApiErrorMessage } from '../utils/apiErrors.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading');
  const [user, setUser] = useState(null);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;
    const token = sessionStorage.getItem(ACCESS_TOKEN_KEY);

    if (!token) {
      setUser(null);
      setError('');
      setStatus('unauthenticated');
      return () => {
        active = false;
      };
    }

    setStatus('loading');
    getCurrentUser()
      .then((currentUser) => {
        if (!active) return;
        setUser(currentUser);
        setError('');
        setStatus('authenticated');
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError.response?.status === 401) {
          sessionStorage.removeItem(ACCESS_TOKEN_KEY);
          setUser(null);
          setError('');
          setStatus('unauthenticated');
          return;
        }
        setError(getApiErrorMessage(requestError));
        setStatus('error');
      });

    return () => {
      active = false;
    };
  }, [retryCount]);

  const login = useCallback(async (credentials) => {
    setIsSubmitting(true);
    try {
      const result = await loginRequest(credentials);
      sessionStorage.setItem(ACCESS_TOKEN_KEY, result.token);
      setUser(result.user);
      setError('');
      setStatus('authenticated');
      return result.user;
    } catch (requestError) {
      throw new Error(getApiErrorMessage(requestError), { cause: requestError });
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    setUser(null);
    setError('');
    setStatus('unauthenticated');
  }, []);

  const updateOwnAccount = useCallback(async (changes) => {
    const updatedUser = await updateAccountRequest(changes);
    setUser(updatedUser);
    return updatedUser;
  }, []);

  const retryAuthentication = useCallback(() => {
    setRetryCount((count) => count + 1);
  }, []);

  const value = useMemo(
    () => ({
      status,
      user,
      error,
      isSubmitting,
      login,
      logout,
      updateOwnAccount,
      retryAuthentication,
    }),
    [status, user, error, isSubmitting, login, logout, updateOwnAccount, retryAuthentication],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return context;
}
