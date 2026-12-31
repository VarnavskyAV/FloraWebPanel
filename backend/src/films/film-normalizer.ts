import { isDeepStrictEqual } from 'node:util';
import {
  FILM_ARRAY_MAP,
  FILM_FIELD_MAP,
  FilmFieldDefinition,
  FilmFieldType,
} from '../config/film-field-map';
import { asFloat, asInt, asRecord, toBigIntId } from '../common/value-parsers';

export interface NormalizedFilm {
  /** Готовые значения колонок Film (включая kinopoiskId, если он валиден). */
  data: Record<string, unknown>;
  warnings: string[];
  countriesProvided: boolean;
  genresProvided: boolean;
  countries?: string[];
  genres?: string[];
}

export interface FilmForDiff {
  source: string;
  fieldOverrides: string[];
  rawJson: unknown;
  countries: string[];
  genres: string[];
  [column: string]: unknown;
}

export interface FilmDiff {
  manualLocked: boolean;
  updates: Record<string, unknown>;
  changedFields: string[];
  lockedFields: string[];
  countriesProvided: boolean;
  countriesChanged: boolean;
  countries?: string[];
  genresProvided: boolean;
  genresChanged: boolean;
  genres?: string[];
  rawChanged: boolean;
}

const coerce = (
  type: FilmFieldType,
  value: unknown,
  maxLength?: number,
): { ok: true; value: unknown } | { ok: false } => {
  switch (type) {
    case 'string':
    case 'text': {
      if (typeof value !== 'string') return { ok: false };
      const trimmed = value.trim();
      if (!trimmed) return { ok: false };
      if (maxLength !== undefined && trimmed.length > maxLength) return { ok: false };
      return { ok: true, value: trimmed };
    }
    case 'int': {
      const parsed = asInt(value);
      return parsed === null ? { ok: false } : { ok: true, value: parsed };
    }
    case 'float': {
      const parsed = asFloat(value);
      return parsed === null ? { ok: false } : { ok: true, value: parsed };
    }
    case 'boolean':
      return typeof value === 'boolean' ? { ok: true, value } : { ok: false };
    case 'bigint': {
      const parsed = toBigIntId(value);
      return parsed === null ? { ok: false } : { ok: true, value: parsed };
    }
    default:
      return { ok: false };
  }
};

const normalizeList = (
  value: unknown,
  valueKey: string,
  label: string,
  warnings: string[],
): string[] | null => {
  if (!Array.isArray(value)) {
    warnings.push(`Поле «${label}» пропущено: ожидается массив`);
    return null;
  }
  const seen = new Set<string>();
  let invalid = 0;
  for (const entry of value) {
    const raw = typeof entry === 'string' ? entry : asRecord(entry)?.[valueKey] ?? null;
    if (typeof raw !== 'string' || !raw.trim()) {
      invalid += 1;
      continue;
    }
    seen.add(raw.trim().slice(0, 160));
  }
  if (invalid > 0) {
    warnings.push(`Поле «${label}»: пропущено некорректных элементов — ${invalid}`);
  }
  return Array.from(seen);
};

/**
 * RAW JSON → нормализованные значения по FILM_FIELD_MAP.
 * Никогда не бросает исключение: неизвестные/невалидные поля остаются в raw_json,
 * а в warnings попадает причина, почему поле не нормализовано.
 */
export const normalizeFilmPayload = (raw: Record<string, unknown>): NormalizedFilm => {
  const data: Record<string, unknown> = {};
  const warnings: string[] = [];

  for (const [apiKey, rawDefinition] of Object.entries(FILM_FIELD_MAP)) {
    const definition = rawDefinition as FilmFieldDefinition;
    if (!(apiKey in raw)) continue;
    const value = raw[apiKey];
    if (value === null || value === undefined) continue; // не затираем существующее пустотой

    const coerced = coerce(definition.type, value, definition.maxLength);
    if (!coerced.ok) {
      warnings.push(
        `Поле «${apiKey}» пропущено: значение не соответствует типу ${definition.type}` +
          (definition.maxLength ? ` или длиннее ${definition.maxLength} символов` : ''),
      );
      continue;
    }
    data[definition.column] = coerced.value;
  }

  const result: NormalizedFilm = {
    data,
    warnings,
    countriesProvided: false,
    genresProvided: false,
  };

  for (const [apiKey, rawDefinition] of Object.entries(FILM_ARRAY_MAP)) {
    const definition = rawDefinition as { target: 'countries' | 'genres'; valueKey: string; label: string };
    if (!(apiKey in raw)) continue;
    const list = normalizeList(raw[apiKey], definition.valueKey, definition.label, warnings);
    if (list === null) continue;
    result[definition.target] = list;
    if (definition.target === 'countries') result.countriesProvided = true;
    else result.genresProvided = true;
  }

  return result;
};

const sameStringSet = (a: string[], b: string[]): boolean => {
  if (a.length !== b.length) return false;
  const left = [...a].sort();
  const right = [...b].sort();
  return left.every((value, index) => value === right[index]);
};

/**
 * Что можно безопасно обновить при resync/import, а что защищено ручными правками.
 *  - source=MANUAL: не обновляется ни одно нормализованное поле (raw_json обновляется всегда);
 *  - source=MIXED: обновляются только поля, которых нет в fieldOverrides;
 *  - source=KINOPOISK: обновляются все нормализованные поля.
 */
export const diffFilm = (
  existing: FilmForDiff,
  normalized: NormalizedFilm,
  rawPayload: unknown,
): FilmDiff => {
  const manualLocked = existing.source === 'MANUAL';
  const overrides = new Set(existing.fieldOverrides);
  const updates: Record<string, unknown> = {};
  const changedFields: string[] = [];
  const lockedFields: string[] = [];

  for (const [column, value] of Object.entries(normalized.data)) {
    if (column === 'kinopoiskId') continue;
    if (manualLocked || overrides.has(column)) {
      lockedFields.push(column);
      continue;
    }
    if (!isDeepStrictEqual(existing[column], value)) {
      updates[column] = value;
      changedFields.push(column);
    }
  }

  let countriesChanged = false;
  if (normalized.countriesProvided) {
    if (manualLocked || overrides.has('countries')) lockedFields.push('countries');
    else countriesChanged = !sameStringSet(existing.countries, normalized.countries ?? []);
  }
  let genresChanged = false;
  if (normalized.genresProvided) {
    if (manualLocked || overrides.has('genres')) lockedFields.push('genres');
    else genresChanged = !sameStringSet(existing.genres, normalized.genres ?? []);
  }

  return {
    manualLocked,
    updates,
    changedFields,
    lockedFields,
    countriesProvided: normalized.countriesProvided,
    countriesChanged,
    ...(normalized.countriesProvided ? { countries: normalized.countries ?? [] } : {}),
    genresProvided: normalized.genresProvided,
    genresChanged,
    ...(normalized.genresProvided ? { genres: normalized.genres ?? [] } : {}),
    rawChanged: !isDeepStrictEqual(existing.rawJson, rawPayload),
  };
};

/** Для тестов и админского UI: колонка → человекочитаемый label. */
export const FILM_COLUMN_LABELS: Record<string, string> = Object.fromEntries(
  Object.values(FILM_FIELD_MAP).map((definition) => [definition.column, definition.label]),
);
