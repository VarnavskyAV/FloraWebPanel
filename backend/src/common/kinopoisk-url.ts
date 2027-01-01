import { toBigIntId } from './value-parsers';

export const MAX_KINOPOISK_ID = 2_147_483_647;

/** Ссылка на Кинопоиск внутри произвольного текста. */
const KINOPOISK_LINK_IN_TEXT_RE =
  /(?:https?:\/\/)?(?:[a-z0-9-]+\.)*kinopoisk\.ru\/[^\s"'«»<>()[\]{}]+/gi;

const normalizeToken = (value: string): string =>
  value
    .trim()
    .replace(/^[("'«[\s]+/, '')
    .replace(/[)"'»\],;.!]+$/, '')
    .trim();

const isKinopoiskHost = (hostname: string): boolean => {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return host === 'kinopoisk.ru' || host.endsWith('.kinopoisk.ru');
};

const parseUrlId = (value: string): bigint | null => {
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value);
  const looksLikeKinopoisk = /^(?:[a-z0-9-]+\.)*kinopoisk\.ru(?:[/?#]|$)/i.test(value);
  if (!hasScheme && !looksLikeKinopoisk) return null;

  let url: URL;
  try {
    url = new URL(hasScheme ? value : `https://${value}`);
  } catch {
    return null;
  }
  if (!isKinopoiskHost(url.hostname)) return null;

  // /film/<id>/ и /series/<id>/ (включая старый формат /level/1/film/<id>/).
  const match = /\/(?:film|series)\/(\d+)(?=\/|$)/i.exec(url.pathname);
  if (!match) return null;
  const id = toBigIntId(match[1]);
  if (id === null || id <= 0n || id > BigInt(MAX_KINOPOISK_ID)) return null;
  return id;
};

/**
 * Разбирает поисковый запрос как kinopoiskId или ссылку на страницу фильма/сериала Кинопоиска.
 * Возвращает null для обычного текста (названия) или некорректного ID/ссылки.
 */
export const parseKinopoiskIdQuery = (raw: string): bigint | null => {
  const value = normalizeToken(raw);
  if (!value) return null;
  if (/^\d+$/.test(value)) {
    const id = toBigIntId(value);
    return id !== null && id > 0n && id <= BigInt(MAX_KINOPOISK_ID) ? id : null;
  }

  const direct = parseUrlId(value);
  if (direct !== null) return direct;

  for (const link of value.match(KINOPOISK_LINK_IN_TEXT_RE) ?? []) {
    const id = parseUrlId(normalizeToken(link));
    if (id !== null) return id;
  }
  return null;
};

/** Строка выглядит как числовой ID или ссылка на Кинопоиск (даже если ID не распознан). */
export const looksLikeKinopoiskQuery = (raw: string): boolean =>
  /^\d+$/.test(raw.trim()) || /kinopoisk\.ru/i.test(raw);
