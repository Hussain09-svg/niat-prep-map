import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../lib/api.js';

const AuthContext = createContext(null);

const SEM_STORAGE_KEY = 'prepmap_selected_semester';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedSemester, setSelectedSemesterState] = useState(() => {
    const saved = Number(localStorage.getItem(SEM_STORAGE_KEY));
    return saved >= 1 && saved <= 8 ? saved : 3;
  });

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }
    apiRequest('/api/auth/me')
      .then((data) => {
        setUser(data.user);
        if (data.user?.selected_semester) {
          setSelectedSemesterState(data.user.selected_semester);
          localStorage.setItem(SEM_STORAGE_KEY, String(data.user.selected_semester));
        }
      })
      .catch(() => {
        setStoredToken('');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    function handleAdminAuthError(e) {
      if (e.detail?.status === 401) {
        setStoredToken('');
        setUser(null);
      }
    }
    window.addEventListener('prepmap:admin-auth-error', handleAdminAuthError);
    return () => window.removeEventListener('prepmap:admin-auth-error', handleAdminAuthError);
  }, []);

  const setAuthSession = (token, nextUser) => {
    setStoredToken(token);
    setUser(nextUser);
    if (nextUser?.selected_semester) {
      setSelectedSemesterState(nextUser.selected_semester);
      localStorage.setItem(SEM_STORAGE_KEY, String(nextUser.selected_semester));
    }
  };

  const logout = () => {
    setStoredToken('');
    setUser(null);
  };

  const updateSemester = async (sem) => {
    const nextSem = Math.min(Math.max(Number(sem) || 3, 1), 8);
    setSelectedSemesterState(nextSem);
    localStorage.setItem(SEM_STORAGE_KEY, String(nextSem));
    if (user) {
      try {
        const res = await apiRequest('/api/auth/me', {
          method: 'PATCH',
          body: { selected_semester: nextSem },
        });
        setUser(res.user);
      } catch {
        // Keep local selection if offline
      }
    }
  };

  const refreshProfile = async () => {
    if (!getStoredToken()) return;
    const res = await apiRequest('/api/auth/me');
    setUser(res.user);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        selectedSemester,
        setAuthSession,
        logout,
        updateSemester,
        refreshProfile,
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
