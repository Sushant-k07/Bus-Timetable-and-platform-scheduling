// auth.jsx: who is logged in, shared with every screen (React context).
// The token is kept in localStorage so a page reload keeps you logged in;
// it expires on the server after 8 hours, and a 401 logs you out here.

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { post, setToken, setUnauthorizedHandler } from '../api/client.js';
import { safeStorage } from './outbox.js';

const storage = safeStorage();
const AuthContext = createContext(null);

// readSaved: the saved { token, user } or null.
function readSaved() {
  try {
    return JSON.parse(storage.getItem('auth') ?? 'null');
  } catch {
    return null;
  }
}

// AuthProvider: wraps the app and provides { user, login, register, logout }.
export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => {
    const saved = readSaved();
    setToken(saved?.token ?? null);
    return saved;
  });

  // keep: store or clear the session and tell the API layer the token.
  const keep = (s) => {
    setToken(s?.token ?? null);
    if (s) storage.setItem('auth', JSON.stringify(s));
    else storage.removeItem('auth');
    setSession(s);
  };

  useEffect(() => {
    setUnauthorizedHandler(() => keep(null));
  }, []);

  const value = useMemo(() => ({
    user: session?.user ?? null,
    // login: POST /api/auth/login; throws ApiError on failure.
    async login(email, password) {
      keep(await post('/api/auth/login', { email, password }));
    },
    // register: passenger sign-up, then logged in.
    async register(name, email, password) {
      keep(await post('/api/auth/register', { name, email, password }));
    },
    logout() {
      keep(null);
    },
  }), [session]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// useAuth: access the session from any component.
export function useAuth() {
  return useContext(AuthContext);
}
