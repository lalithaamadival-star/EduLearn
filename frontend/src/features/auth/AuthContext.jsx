import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../../services/api';
import {
  safeGetStorageItem,
  safeSetStorageItem,
  safeRemoveStorageItem,
  safeJsonParse
} from '../../utils/storage';

const AuthContext = createContext(null);

const SESSION_CLEAR_KEYS = [
  'accessed_auth_user',
  'accessed_auth_token',
  'accessed_selected_teacher_id',
  'accessed_local_assignments',
  'accessed_local_quizzes',
  'accessed_local_lessons',
  'accessed_local_bookmarks',
  'accessed_local_notes',
  'accessed_local_revision'
];

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = safeGetStorageItem('accessed_auth_user');
    return safeJsonParse(saved, null);
  });

  const [token, setToken] = useState(() => {
    return safeGetStorageItem('accessed_auth_token') || null;
  });

  const [loading, setLoading] = useState(false);

  const clearSessionState = useCallback(() => {
    setUser(null);
    setToken(null);
    SESSION_CLEAR_KEYS.forEach((key) => safeRemoveStorageItem(key));
  }, []);

  useEffect(() => {
    if (user) {
      safeSetStorageItem('accessed_auth_user', JSON.stringify(user));
    } else {
      safeRemoveStorageItem('accessed_auth_user');
    }
    if (token) {
      safeSetStorageItem('accessed_auth_token', token);
    } else {
      safeRemoveStorageItem('accessed_auth_token');
    }
  }, [user, token]);

  // Verify persisted session token once on mount against live backend if reachable
  useEffect(() => {
    if (!token || import.meta.env.VITE_DEMO_MODE === 'true') return;
    let active = true;
    api.getMe().then((res) => {
      if (!active || !res) return;
      if (res.unauthorized) {
        clearSessionState();
        return;
      }
      if (res.user && res.fromLiveServer) {
        setUser((prev) => ({ ...(prev || {}), ...res.user }));
      }
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [token, clearSessionState]);

  const login = async (email, password, roleHint = 'STUDENT') => {
    setLoading(true);
    try {
      const res = await api.login({ email, password, role_hint: roleHint });
      const userRole = (res.user?.role || '').toUpperCase();
      const expectedRole = (roleHint || '').toUpperCase();

      if (expectedRole && userRole !== expectedRole && userRole !== 'ADMIN') {
        if (userRole === 'TEACHER') {
          throw new Error("This account is registered as an Educator/Teacher. Please select 'Teacher Curriculum Suite' from the dropdown to sign in.");
        }
        throw new Error("This account is registered as a Student. Please select 'Student Learning Workspace' from the dropdown to sign in.");
      }

      setUser(res.user);
      setToken(res.access_token);
      if (res.user?.selected_teacher_id) {
        safeSetStorageItem('accessed_selected_teacher_id', res.user.selected_teacher_id);
      }
      return res.user;
    } finally {
      setLoading(false);
    }
  };

  const signup = async ({ email, password, full_name, role = 'STUDENT', organization = '', teacher_id = null }) => {
    setLoading(true);
    try {
      const res = await api.signup({ email, password, full_name, role, organization, teacher_id });
      setUser(res.user);
      setToken(res.access_token);
      if (res.user?.selected_teacher_id) {
        safeSetStorageItem('accessed_selected_teacher_id', res.user.selected_teacher_id);
      }
      return res.user;
    } finally {
      setLoading(false);
    }
  };

  const setSelectedTeacher = (teacherId) => {
    if (teacherId) {
      safeSetStorageItem('accessed_selected_teacher_id', teacherId);
    }
    setUser((prev) => (prev ? { ...prev, selected_teacher_id: teacherId } : prev));
  };

  const logout = () => {
    clearSessionState();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: !!user && !!token,
        isTeacher: !!user && user?.role?.toUpperCase() === 'TEACHER',
        isStudent: !!user && user?.role?.toUpperCase() === 'STUDENT',
        login,
        signup,
        logout,
        setSelectedTeacher
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
