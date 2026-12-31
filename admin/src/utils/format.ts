import dayjs from 'dayjs';
import type { ApiRole, FilmSource, ImportAction } from '../api/types';

export const formatDateTime = (value?: string | null): string =>
  value ? dayjs(value).format('DD.MM.YYYY HH:mm') : '—';

export const formatDate = (value?: string | null): string =>
  value ? dayjs(value).format('DD.MM.YYYY') : '—';

export const formatShortDate = (value?: string | null): string =>
  value ? dayjs(value).format('DD.MM') : '—';

export const formatNumber = (value?: number | null, digits = 0): string => {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('ru-RU', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
};

export const formatRating = (value?: number | null): string =>
  value === null || value === undefined ? '—' : value.toFixed(1);

export const formatDuration = (seconds?: number | null): string => {
  if (seconds === null || seconds === undefined) return '—';
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} ч ${String(m).padStart(2, '0')} мин`;
  if (m > 0) return `${m} мин ${String(s).padStart(2, '0')} с`;
  return `${s} с`;
};

export const formatPercent = (value?: number | null, digits = 1): string => {
  if (value === null || value === undefined) return '—';
  return `${(value * 100).toFixed(digits).replace('.', ',')}%`;
};

export const formatBytes = (bytes?: number | null): string => {
  if (bytes === null || bytes === undefined) return '—';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} МБ`;
};

export const formatJsonPreview = (value: unknown, maxLength = 90): string => {
  let text: string;
  try {
    text = typeof value === 'string' ? value : JSON.stringify(value);
  } catch {
    text = String(value);
  }
  if (!text) return '—';
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
};

export const roleLabel: Record<ApiRole, string> = {
  user: 'Пользователь',
  moderator: 'Модератор',
  admin: 'Администратор',
};

export const roleColor: Record<ApiRole, string> = {
  user: 'default',
  moderator: 'gold',
  admin: 'geekblue',
};

export const sourceLabel: Record<FilmSource, string> = {
  kinopoisk: 'Kinopoisk',
  manual: 'Manual',
  mixed: 'Mixed',
};

export const sourceColor: Record<FilmSource, string> = {
  kinopoisk: 'blue',
  manual: 'purple',
  mixed: 'gold',
};

export const importActionLabel: Record<ImportAction, string> = {
  created: 'Создан',
  updated: 'Обновлён',
  unchanged: 'Без изменений',
  failed: 'Ошибка',
};

export const importActionColor: Record<ImportAction, string> = {
  created: 'green',
  updated: 'blue',
  unchanged: 'default',
  failed: 'red',
};

export const deviceTypeLabels: Record<string, string> = {
  tv: 'ТВ',
  phone: 'Телефон',
  web: 'Web',
};

export const linkStatusMeta: Record<string, { label: string; color: string }> = {
  pending: { label: 'Ожидает', color: 'processing' },
  confirmed: { label: 'Подтверждён', color: 'cyan' },
  consumed: { label: 'Использован', color: 'green' },
  expired: { label: 'Истёк', color: 'default' },
  cancelled: { label: 'Отменён', color: 'red' },
};

