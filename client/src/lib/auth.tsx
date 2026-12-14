import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '../api';
import type { AuthUser } from '../types';

interface AuthState {
  user: AuthUser | null;
  ready: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setUser((await api.auth.me()).user);
    } catch {
      setUser(null);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    await api.auth.logout().catch(() => {});
    setUser(null);
  }, []);

  return <AuthContext.Provider value={{ user, ready, refresh, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth поза AuthProvider');
  return ctx;
}

/** Куди веде «Кабінет» для цього акаунта */
export function cabinetPath(user: AuthUser): string {
  return user.kind === 'personal' ? '/me' : '/cabinet';
}

/** «Кабінет СТО», «Кабінет постачальника», «Мій кабінет» */
export function cabinetTitle(user: AuthUser): string {
  return user.kind === 'personal' ? 'Мій кабінет' : user.stationKind === 'shop' ? 'Кабінет постачальника' : 'Кабінет СТО';
}
