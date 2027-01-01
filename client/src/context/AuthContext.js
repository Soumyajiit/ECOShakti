import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiRequest, getStoredToken, setStoredToken, setUnauthorizedHandler } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authSlow, setAuthSlow] = useState(false);

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setAuthLoading(false);
    setAuthSlow(false);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    let active = true;
    const slowTimer = setTimeout(() => {
      if (active) setAuthSlow(true);
    }, 3500);

    async function verifySession() {
      const token = getStoredToken();
      if (!token) {
        if (active) setAuthLoading(false);
        return;
      }
      try {
        const res = await apiRequest('/api/auth/me', { token, timeoutMs: 12000 });
        if (active) setUser(res.user);
      } catch (err) {
        if (err?.status === 401 || err?.status === 403 || !err?.code) {
          setStoredToken(null);
        }
        if (active) setUser(null);
      } finally {
        clearTimeout(slowTimer);
        if (active) {
          setAuthSlow(false);
          setAuthLoading(false);
        }
      }
    }
    verifySession();
    return () => {
      active = false;
      clearTimeout(slowTimer);
    };
  }, []);

  const login = useCallback(async ({ email, password }) => {
    const res = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password },
      token: null,
    });
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(async ({ name, email, password }) => {
    const res = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: { name, email, password },
      token: null,
    });
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const loginWithGoogle = useCallback(async (credential) => {
    const res = await apiRequest('/api/auth/google', {
      method: 'POST',
      body: { credential },
      token: null,
    });
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const updateProfile = useCallback(async (updates) => {
    const res = await apiRequest('/api/auth/profile', {
      method: 'PATCH',
      body: updates,
    });
    setUser(res.user);
    return res.user;
  }, []);

  const changePassword = useCallback(async ({ currentPassword, newPassword }) => {
    return apiRequest('/api/auth/password', {
      method: 'PATCH',
      body: { currentPassword, newPassword },
    });
  }, []);

  const refreshUser = useCallback(async () => {
    const res = await apiRequest('/api/auth/me');
    setUser(res.user);
    return res.user;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        authLoading,
        authSlow,
        login,
        register,
        loginWithGoogle,
        logout,
        updateProfile,
        changePassword,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
