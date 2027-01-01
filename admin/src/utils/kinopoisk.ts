/** Верхняя граница kinopoiskId, которую принимает backend (BIGINT + ограничение API). */
export const MAX_KINOPOISK_ID = 2_147_483_647;
/** Лимит ID за одно добавление в очередь. */
export const MAX_KINOPOISK_ENQUEUE = 5000;
/** Пример ссылки для подсказок в интерфейсе. */
export const KINOPOISK_URL_EXAMPLE = 'https://www.kinopoisk.ru/film/589290/';

/** Ссылка на Кинопоиск внутри произвольного текста (например, из сообщения «Смотреть: …»). */
const KINOPOISK_LINK_IN_TEXT_RE =
  /(?:https?:\/\/)?(?:[a-z0-9-]+\.)*kinopoisk\.ru\/[^\s"'«»<>()[\]{}]+/gi;

const hint = `Укажите число или ссылку вида ${KINOPOISK_URL_EXAMPLE}.`;

/** Убирает обёртки и хвостовую пунктуацию, которые попадают при копировании ссылок. */
const normalizeToken = (value: string): string =>
  value
    .trim()
    .replace(/^[("'«[\s]+/, '')
    .replace(/[)"'»\],;.!]+$/, '')
    .trim();

const assertId = (value: number): number => {
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_KINOPOISK_ID) {
    throw new Error(`kinopoiskId должен быть целым числом от 1 до ${MAX_KINOPOISK_ID}`);
  }
  return value;
};

const isKinopoiskHost = (hostname: string): boolean => {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return host === 'kinopoisk.ru' || host.endsWith('.kinopoisk.ru');
};

/**
 * Достаёт ID из ссылки на страницу Кинопоиска: /film/<id>/, /series/<id>/
 * (в том числе старый формат /level/1/film/<id>/, m.kinopoisk.ru, без схемы и с query-параметрами).
 * Возвращает null, если строка не ссылка на Кинопоиск или ID в ней нет.
 */
const extractIdFromUrl = (value: string): number | null => {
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

  const match = /\/(?:film|series)\/(\d+)(?=\/|$)/i.exec(url.pathname);
  if (!match) return null;
  return assertId(Number(match[1]));
};

/**
 * Разбирает один kinopoiskId: число или ссылку на страницу фильма/сериала Кинопоиска.
 * Если ссылка вставлена внутри текста, ищет первую подходящую ссылку в нём.
 */
export const parseKinopoiskId = (raw: string): number => {
  const value = normalizeToken(raw);
  if (!value) throw new Error('Укажите kinopoiskId или ссылку на страницу Кинопоиска.');
  if (/^\d+$/.test(value)) return assertId(Number(value));

  const direct = extractIdFromUrl(value);
  if (direct !== null) return direct;

  for (const link of value.match(KINOPOISK_LINK_IN_TEXT_RE) ?? []) {
    const id = extractIdFromUrl(normalizeToken(link));
    if (id !== null) return id;
  }

  throw new Error(`Не удалось найти kinopoiskId в «${value}». ${hint}`);
};

/**
 * Разбирает список «301, 666, 900-950» и/или ссылки на Кинопоиск
 * (через запятую, пробел, точку с запятой или перенос строки) в уникальный список ID.
 */
export const parseKinopoiskIds = (raw: string): number[] => {
  const tokens = raw
    .split(/[\s,;]+/)
    .map(normalizeToken)
    .filter(Boolean);
  if (tokens.length === 0) {
    throw new Error('Укажите хотя бы один kinopoiskId, ссылку на Кинопоиск или диапазон.');
  }

  const ids = new Set<number>();
  const add = (value: number) => {
    ids.add(assertId(value));
    if (ids.size > MAX_KINOPOISK_ENQUEUE) {
      throw new Error(`За один раз можно добавить не более ${MAX_KINOPOISK_ENQUEUE} kinopoiskId.`);
    }
  };

  for (const token of tokens) {
    const range = /^(\d+)\s*[-–—]\s*(\d+)$/.exec(token);
    if (range) {
      const from = Number(range[1]);
      const to = Number(range[2]);
      if (from < 1 || to > MAX_KINOPOISK_ID || from > to) {
        throw new Error(`Некорректный диапазон: ${token}`);
      }
      if (ids.size + (to - from + 1) > MAX_KINOPOISK_ENQUEUE) {
        throw new Error(`За один раз можно добавить не более ${MAX_KINOPOISK_ENQUEUE} kinopoiskId.`);
      }
      for (let id = from; id <= to; id += 1) ids.add(id);
      continue;
    }
    add(parseKinopoiskId(token));
  }
  return Array.from(ids);
};

/**
 * Нормализует поисковый запрос в панели:
 *  - ссылку на страницу Кинопоиска превращает в kinopoiskId (URL отсекается);
 *  - числовой ID оставляет как есть;
 *  - обычный текст (название) возвращает без изменений.
 */
export const normalizeKinopoiskSearch = (raw: string): string => {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^\d+$/.test(trimmed)) return trimmed;
  try {
    return String(parseKinopoiskId(trimmed));
  } catch {
    return trimmed;
  }
};
