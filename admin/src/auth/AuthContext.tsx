import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, AUTH_CHANGED_EVENT, tokenStore } from '../api/client';
import type { AuthResponse, AuthUser } from '../api/types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const STAFF_ROLES = new Set(['admin', 'moderator']);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const onAuthChanged = () => {
      if (active) setUser(null);
    };
    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);

    const boot = async () => {
      if (!tokenStore.access()) {
        if (active) setLoading(false);
        return;
      }
      try {
        const data = await api.get<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        if (STAFF_ROLES.has(data.user.role)) {
          setUser(data.user);
        } else {
          tokenStore.clear();
          setUser(null);
        }
      } catch {
        if (active) {
          tokenStore.clear();
          setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void boot();

    return () => {
      active = false;
      window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const data = await api.post<AuthResponse>('/auth/login', { email, password });
    if (!STAFF_ROLES.has(data.user.role)) {
      throw new Error('Недостаточно прав. В панель могут входить только администраторы и модераторы.');
    }
    tokenStore.set(data);
    setUser(data.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', { refreshToken: tokenStore.refresh() ?? undefined });
    } catch {
      // Даже если сервер недоступен, локальную сессию завершаем.
    } finally {
      tokenStore.clear();
      setUser(null);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const data = await api.get<{ user: AuthUser }>('/auth/me');
    if (STAFF_ROLES.has(data.user.role)) {
      setUser(data.user);
    } else {
      tokenStore.clear();
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, login, logout, refreshUser }),
    [user, loading, login, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
};
