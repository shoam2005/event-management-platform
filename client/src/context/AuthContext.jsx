import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../services/api.js';

const AuthContext = createContext(null);

const TOKEN_KEY = 'token';
const USER_KEY = 'user';

function readStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [user, setUser] = useState(() => readStoredUser());
  const [isAuthLoading, setIsAuthLoading] = useState(Boolean(localStorage.getItem(TOKEN_KEY)));

  const persistAuth = useCallback((nextToken, nextUser) => {
    setToken(nextToken || '');
    setUser(nextUser || null);

    if (nextToken) {
      localStorage.setItem(TOKEN_KEY, nextToken);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }

    if (nextUser) {
      localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    } else {
      localStorage.removeItem(USER_KEY);
    }
  }, []);

  // אימות מול השרת בטעינה (תואם ל-GET /api/auth/me שמחזיר { user })
  useEffect(() => {
    let active = true;

    if (!token) {
      setIsAuthLoading(false);
      return undefined;
    }

    (async () => {
      try {
        const data = await apiRequest('/auth/me', { token });
        if (active && data?.user) {
          setUser(data.user);
          localStorage.setItem(USER_KEY, JSON.stringify(data.user));
        }
      } catch (err) {
        if (active && (err.status === 401 || err.status === 403)) {
          persistAuth('', null);
        }
      } finally {
        if (active) setIsAuthLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [persistAuth, token]);

  const login = useCallback(
    async (credentials) => {
      const data = await apiRequest('/auth/login', {
        method: 'POST',
        body: credentials,
      });
      persistAuth(data.token, data.user);
      return data;
    },
    [persistAuth]
  );

  const logout = useCallback(() => {
    persistAuth('', null);
  }, [persistAuth]);

  const value = useMemo(
    () => ({
      token: token || '',
      user,
      isAuthenticated: Boolean(token),
      isAuthLoading,
      login,
      logout,
      setAuthSession: persistAuth,
    }),
    [isAuthLoading, login, logout, persistAuth, token, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}