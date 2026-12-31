import axios, { type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';
import type { AuthResponse } from './types';

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');
export const AUTH_CHANGED_EVENT = 'flora:auth-changed';

const ACCESS_KEY = 'flora.admin.access';
const REFRESH_KEY = 'flora.admin.refresh';

export const tokenStore = {
  access: (): string | null => localStorage.getItem(ACCESS_KEY),
  refresh: (): string | null => localStorage.getItem(REFRESH_KEY),
  set(tokens: { accessToken: string; refreshToken: string }): void {
    localStorage.setItem(ACCESS_KEY, tokens.accessToken);
    localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  },
  clear(): void {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

const http = axios.create({
  baseURL: API_BASE,
  timeout: 45_000,
  headers: { Accept: 'application/json' },
});

http.interceptors.request.use((config) => {
  const token = tokenStore.access();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

const refreshAccessToken = (): Promise<string | null> => {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const refreshToken = tokenStore.refresh();
    if (!refreshToken) return null;
    try {
      const response = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!response.ok) throw new Error(`refresh failed: ${response.status}`);
      const data = (await response.json()) as AuthResponse;
      tokenStore.set(data);
      return data.accessToken;
    } catch {
      tokenStore.clear();
      window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
};

type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

http.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (axios.isAxiosError(error)) {
      const original = error.config as RetriableConfig | undefined;
      // Refresh имеет смысл для защищённых вызовов (/auth/me, /auth/logout, ...),
      // но не для попыток входа/регистрации и самого /auth/refresh.
      const url = original?.url ?? '';
      const refreshIsPointless =
        url.includes('/auth/refresh') || url.includes('/auth/login') || url.includes('/auth/register');
      if (
        error.response?.status === 401 &&
        original &&
        !original._retry &&
        !refreshIsPointless &&
        tokenStore.refresh()
      ) {
        original._retry = true;
        const access = await refreshAccessToken();
        if (access) {
          original.headers.Authorization = `Bearer ${access}`;
          return http(original);
        }
      }
    }
    return Promise.reject(error);
  },
);

const get = <T>(url: string, config?: AxiosRequestConfig): Promise<T> =>
  http.get<T>(url, config).then((response) => response.data);
const post = <T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> =>
  http.post<T>(url, data, config).then((response) => response.data);
const put = <T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> =>
  http.put<T>(url, data, config).then((response) => response.data);
const patch = <T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> =>
  http.patch<T>(url, data, config).then((response) => response.data);
const del = <T>(url: string, config?: AxiosRequestConfig): Promise<T> =>
  http.delete<T>(url, config).then((response) => response.data);

const uploadImage = (file: File, folder = 'posters'): Promise<{ url: string; key: string }> => {
  const form = new FormData();
  form.append('file', file);
  form.append('folder', folder);
  return http
    .post<{ url: string; key: string }>('/uploads/images', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 90_000,
    })
    .then((response) => response.data);
};

export const api = { get, post, put, patch, delete: del, uploadImage };

export const errorMessage = (error: unknown, fallback = 'Что-то пошло не так'): string => {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as
      | { message?: unknown; errors?: unknown; error?: unknown }
      | undefined;
    if (typeof data?.message === 'string') {
      const extras = Array.isArray(data.errors) ? data.errors.filter((v): v is string => typeof v === 'string') : [];
      return extras.length ? `${data.message}: ${extras.join('; ')}` : data.message;
    }
    if (Array.isArray(data?.message)) return data.message.join('; ');
    if (typeof data?.error === 'string') return data.error;
    if (error.response?.status === 429) return 'Слишком много запросов. Попробуйте чуть позже.';
    if (error.response?.status === 403) return 'Недостаточно прав для этого действия.';
    if (error.response?.status === 502 || error.response?.status === 503) {
      return 'Сервер или объектное хранилище временно недоступны.';
    }
    if (error.code === 'ECONNABORTED') return 'Сервер не ответил вовремя. Попробуйте ещё раз.';
    if (!error.response) return 'Нет связи с API. Проверьте, что backend запущен.';
    return `Ошибка API (${error.response.status})`;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
};
