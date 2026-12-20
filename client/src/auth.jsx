import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, clearSession, getStoredUser, getToken, setSession } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (getToken() ? getStoredUser() : null));
  const [checking, setChecking] = useState(Boolean(getToken()));

  useEffect(() => {
    let active = true;
    const onUnauthorized = () => setUser(null);
    window.addEventListener('ha-unauthorized', onUnauthorized);
    if (getToken()) {
      api
        .get('/auth/me')
        .then((data) => {
          if (active && data?.user) {
            setUser(data.user);
            setSession(getToken(), data.user);
          }
        })
        .catch(() => {
          if (active) setUser(null);
        })
        .finally(() => {
          if (active) setChecking(false);
        });
    }
    return () => {
      active = false;
      window.removeEventListener('ha-unauthorized', onUnauthorized);
    };
  }, []);

  const login = useCallback(async (phone, password, portal) => {
    const data = await api.post('/auth/login', { phone, password, ...(portal ? { portal } : {}) });
    setSession(data.token, data.user);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore network errors on logout
    }
    clearSession();
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, checking, login, logout }), [user, checking, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
