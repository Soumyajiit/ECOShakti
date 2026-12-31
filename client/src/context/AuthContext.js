import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiRequest, getStoredToken, setStoredToken, setUnauthorizedHandler } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    let active = true;
    async function verifySession() {
      const token = getStoredToken();
      if (!token) {
        if (active) setAuthLoading(false);
        return;
      }
      try {
        const res = await apiRequest('/api/auth/me', { token });
        if (active) setUser(res.user);
      } catch {
        setStoredToken(null);
        if (active) setUser(null);
      } finally {
        if (active) setAuthLoading(false);
      }
    }
    verifySession();
    return () => {
      active = false;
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
