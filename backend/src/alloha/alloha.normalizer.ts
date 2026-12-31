import { asFloat, asInt, asRecord, asString, toBigIntId } from '../common/value-parsers';
import { MAX_KINOPOISK_ID } from './alloha.constants';

/**
 * Приводит объект фильма Alloha к формату ответа kinopoiskapiunofficial.tech v2.2.
 *
 * В результат попадают только поля эталонного JSON, которые Alloha действительно отдаёт
 * (плюс вычисляемые из них filmLength/webUrl/serial/type). Всё остальное — актёры, iframe,
 * озвучки, quality, premiere_ru, id_tmdb и т.п. — пока отсекается.
 *
 * Возвращает null, если у элемента нет пригодного id_kp: такой элемент импортировать некуда.
 */
export const normalizeAllohaFilm = (raw: unknown): Record<string, unknown> | null => {
  const record = asRecord(raw);
  if (!record) return null;

  const id = toBigIntId(record.id_kp);
  if (id === null || id <= 0n || id > BigInt(MAX_KINOPOISK_ID)) return null;

  const payload: Record<string, unknown> = {
    kinopoiskId: Number(id),
    webUrl: `https://www.kinopoisk.ru/film/${id.toString()}/`,
  };

  const imdbId = asString(record.id_imdb, 64);
  if (imdbId) payload.imdbId = imdbId;

  const nameRu = asString(record.name);
  if (nameRu) payload.nameRu = nameRu;

  // Alloha отдаёт одно оригинальное название (original_name). В эталонном JSON Кинопоиска
  // это nameOriginal; отдельного nameEn у Alloha нет, поэтому его не заполняем.
  const originalName = asString(record.original_name);
  if (originalName) payload.nameOriginal = originalName;

  const category = mapCategory(record.category_id, record.category);
  if (category.type) payload.type = category.type;
  if (category.serial !== undefined) payload.serial = category.serial;

  const year = asInt(record.year, 1800, 2200);
  if (year !== null) payload.year = year;

  const filmLength = mapFilmLength(record.time);
  if (filmLength !== null) payload.filmLength = filmLength;

  const slogan = asString(record.tagline);
  if (slogan) payload.slogan = slogan;

  const description = asString(record.description);
  if (description) payload.description = description;

  const ratingKinopoisk = asFloat(record.rating_kp);
  if (ratingKinopoisk !== null) payload.ratingKinopoisk = ratingKinopoisk;

  const ratingImdb = asFloat(record.rating_imdb);
  if (ratingImdb !== null) payload.ratingImdb = ratingImdb;

  const ratingMpaa = mapMpaa(record.rating_mpaa);
  if (ratingMpaa) payload.ratingMpaa = ratingMpaa;

  const ratingAgeLimits = mapAgeLimits(record.age_restrictions);
  if (ratingAgeLimits) payload.ratingAgeLimits = ratingAgeLimits;

  const posterUrl = asString(record.poster);
  if (posterUrl) payload.posterUrl = posterUrl;

  const countries = splitCommaList(record.country);
  if (countries) payload.countries = countries.map((country) => ({ country }));

  const genres = splitCommaList(record.genre);
  if (genres) payload.genres = genres.map((genre) => ({ genre }));

  return payload;
};

const mapCategory = (
  categoryIdRaw: unknown,
  categoryRaw: unknown,
): { type?: string; serial?: boolean } => {
  // В ответе по одному фильму Alloha кладёт в category числовой ID (1),
  // а в элементах списка — строку ("Фильм") и дополнительное поле category_id.
  const categoryId = asInt(categoryIdRaw ?? categoryRaw);
  const category = (asString(categoryRaw) ?? '').toLowerCase();

  const isSeries = categoryId === 2 || category.includes('сериал') || category === 'serial';
  if (isSeries) return { type: 'TV_SERIES', serial: true };

  if (categoryId === 1 || category === 'фильм' || category === 'movie' || category.includes('мультфильм')) {
    return { type: 'FILM', serial: false };
  }
  if (category.includes('шоу')) return { type: 'TV_SHOW' };

  return {};
};

const mapFilmLength = (value: unknown): number | null => {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null;
  }
  const text = asString(value);
  if (!text) return null;

  // Alloha отдаёт длительность как "HH:MM" (например, "03:21" = 201 минута).
  const hoursMinutes = /^(\d{1,3}):(\d{2})$/.exec(text);
  if (hoursMinutes) {
    const minutesPart = Number(hoursMinutes[2]);
    if (minutesPart > 59) return null;
    const total = Number(hoursMinutes[1]) * 60 + minutesPart;
    return total > 0 ? total : null;
  }

  const onlyMinutes = /^(\d+)(?:\s*мин\.?)?$/i.exec(text);
  if (onlyMinutes) {
    const minutes = Number(onlyMinutes[1]);
    return minutes > 0 ? minutes : null;
  }
  return null;
};

const mapMpaa = (value: unknown): string | null => {
  const text = asString(value);
  if (!text) return null;
  // В эталонном JSON значения без дефиса и в нижнем регистре: "pg13", "nc17", "r".
  return text.toLowerCase().replace(/[\s-]+/g, '');
};

const mapAgeLimits = (value: unknown): string | null => {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 0 && value <= 99 ? `age${value}` : null;
  }
  const text = asString(value);
  if (!text) return null;
  if (/^age\d+$/i.test(text)) return text.toLowerCase();
  const digits = /^(\d{1,2})\+?$/.exec(text);
  return digits ? `age${Number(digits[1])}` : null;
};

const splitCommaList = (value: unknown): string[] | null => {
  const text = asString(value);
  if (!text) return null;
  const seen = new Set<string>();
  for (const part of text.split(',')) {
    const trimmed = part.trim();
    if (trimmed) seen.add(trimmed);
  }
  return seen.size > 0 ? Array.from(seen) : null;
};
