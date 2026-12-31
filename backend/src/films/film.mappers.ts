import { Film, FilmAttribute, FilmRelation, FilmResource, FilmSource } from '@prisma/client';
import { FILM_FIELD_MAP } from '../config/film-field-map';
import { bigIntToJson } from '../common/value-parsers';

export type ApiFilmSource = 'kinopoisk' | 'manual' | 'mixed';

export type FilmCore = Film & {
  countries: Array<{ country: string }>;
  genres: Array<{ genre: string }>;
};

export type FilmTarget = {
  id: string;
  kinopoiskId: bigint;
  nameRu: string | null;
  nameEn: string | null;
  nameOriginal: string | null;
  year: number | null;
  type: string | null;
  posterUrl: string | null;
  posterUrlPreview: string | null;
  ratingKinopoisk: number | null;
  isBlocked?: boolean;
};

export type FilmResourceRow = FilmResource & {
  creator?: { id: string; email: string; nickname: string } | null;
};

export type FilmRelationRow = FilmRelation & {
  targetFilm?: FilmTarget | null;
  creator?: { id: string; email: string; nickname: string } | null;
};

export const sourceToApi = (source: FilmSource): ApiFilmSource => {
  switch (source) {
    case FilmSource.MANUAL:
      return 'manual';
    case FilmSource.MIXED:
      return 'mixed';
    default:
      return 'kinopoisk';
  }
};

export const sourceFromApi = (source: ApiFilmSource): FilmSource => {
  switch (source) {
    case 'manual':
      return FilmSource.MANUAL;
    case 'mixed':
      return FilmSource.MIXED;
    default:
      return FilmSource.KINOPOISK;
  }
};

/**
 * Стабильная нормализованная схема. Строится из FILM_FIELD_MAP, поэтому
 * добавление поля в маппинг автоматически добавляет его в публичный ответ.
 */
export const toNormalizedFilmDto = (film: Film): Record<string, unknown> => {
  const dto: Record<string, unknown> = { id: film.id };
  for (const definition of Object.values(FILM_FIELD_MAP)) {
    const value = (film as unknown as Record<string, unknown>)[definition.column];
    dto[definition.column] = definition.type === 'bigint' && typeof value === 'bigint' ? bigIntToJson(value) : value ?? null;
  }
  return dto;
};

const sortedCountries = (film: FilmCore): string[] =>
  film.countries.map((entry) => entry.country).sort((a, b) => a.localeCompare(b, 'ru'));

const sortedGenres = (film: FilmCore): string[] =>
  film.genres.map((entry) => entry.genre).sort((a, b) => a.localeCompare(b, 'ru'));

export const toPublicFilm = (film: FilmCore): Record<string, unknown> => ({
  ...toNormalizedFilmDto(film),
  countries: sortedCountries(film),
  genres: sortedGenres(film),
});

export const toAdminFilmBase = (film: FilmCore): Record<string, unknown> => ({
  ...toNormalizedFilmDto(film),
  countries: sortedCountries(film),
  genres: sortedGenres(film),
  rawJson: film.rawJson,
  source: sourceToApi(film.source),
  sourceVersion: film.sourceVersion,
  lastSyncAt: film.lastSyncAt,
  fieldOverrides: film.fieldOverrides,
  isBlocked: film.isBlocked,
  blockedReason: film.blockedReason,
  createdAt: film.createdAt,
  updatedAt: film.updatedAt,
});

export const toFilmSummary = (film: Film & { isBlocked?: boolean }) => ({
  id: film.id,
  kinopoiskId: bigIntToJson(film.kinopoiskId),
  nameRu: film.nameRu,
  nameEn: film.nameEn,
  nameOriginal: film.nameOriginal,
  year: film.year,
  type: film.type,
  posterUrl: film.posterUrl,
  posterUrlPreview: film.posterUrlPreview,
  ratingKinopoisk: film.ratingKinopoisk,
});

export const toTargetSummary = (target: FilmTarget, includeBlocked: boolean) => ({
  id: target.id,
  kinopoiskId: bigIntToJson(target.kinopoiskId),
  nameRu: target.nameRu,
  nameEn: target.nameEn,
  nameOriginal: target.nameOriginal,
  year: target.year,
  type: target.type,
  posterUrl: target.posterUrl,
  posterUrlPreview: target.posterUrlPreview,
  ratingKinopoisk: target.ratingKinopoisk,
  ...(includeBlocked ? { isBlocked: target.isBlocked ?? false } : {}),
});

export const toPublicResource = (resource: FilmResource) => ({
  id: resource.id,
  provider: resource.provider,
  resourceType: resource.resourceType,
  title: resource.title,
  url: resource.url,
  language: resource.language,
  quality: resource.quality,
  isOfficial: resource.isOfficial,
  isActive: resource.isActive,
  priority: resource.priority,
  metadata: resource.metadata ?? {},
});

export const toAdminResource = (resource: FilmResourceRow) => ({
  ...toPublicResource(resource),
  filmId: resource.filmId,
  createdBy: resource.createdBy,
  creator: resource.creator ?? null,
  createdAt: resource.createdAt,
  updatedAt: resource.updatedAt,
});

export const toPublicRelation = (relation: FilmRelationRow) => ({
  id: relation.id,
  relationType: relation.relationType,
  targetFilmId: relation.targetFilmId,
  externalUrl: relation.externalUrl,
  title: relation.title,
  description: relation.description,
  priority: relation.priority,
  metadata: relation.metadata ?? {},
  targetFilm: relation.targetFilm ? toTargetSummary(relation.targetFilm, false) : null,
});

export const toAdminRelation = (relation: FilmRelationRow) => ({
  ...toPublicRelation(relation),
  filmId: relation.filmId,
  createdBy: relation.createdBy,
  creator: relation.creator ?? null,
  createdAt: relation.createdAt,
  updatedAt: relation.updatedAt,
  targetFilm: relation.targetFilm ? toTargetSummary(relation.targetFilm, true) : null,
});

export const toAdminAttribute = (attribute: FilmAttribute) => ({
  id: attribute.id,
  filmId: attribute.filmId,
  key: attribute.key,
  value: attribute.value,
  createdAt: attribute.createdAt,
  updatedAt: attribute.updatedAt,
});

export const TARGET_FILM_SELECT = {
  id: true,
  kinopoiskId: true,
  nameRu: true,
  nameEn: true,
  nameOriginal: true,
  year: true,
  type: true,
  posterUrl: true,
  posterUrlPreview: true,
  ratingKinopoisk: true,
  isBlocked: true,
} as const;

