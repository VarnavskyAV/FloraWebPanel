/**
 * ЕДИНЫЙ ИСТОЧНИК ПРАВДЫ для маппинга сырого JSON Кинопоиска в normalized-колонки films.
 *
 * Правила:
 *  - ключ объекта = поле во входящем JSON;
 *  - column = колонка Prisma-модели Film;
 *  - type описывает мягкую коэрцию значения (невалидное значение пропускается с warning);
 *  - editable управляет тем, что админ может менять через PATCH /admin/films/:id.
 *
 * Чтобы добавить новое поле из новой версии API: добавьте запись сюда + колонку в Prisma-схему.
 * Всё, что не описано здесь, не теряется: оно остаётся в films.raw_json.
 */
export type FilmFieldType = 'string' | 'text' | 'int' | 'float' | 'boolean' | 'bigint';

export interface FilmFieldDefinition {
  column: string;
  type: FilmFieldType;
  label: string;
  required?: boolean;
  editable: boolean;
  /** Для varchar-колонок: значения длиннее пропускаются с warning, а не роняют импорт. */
  maxLength?: number;
}

export const FILM_FIELD_MAP = {
  kinopoiskId: { column: 'kinopoiskId', type: 'bigint', label: 'Kinopoisk ID', required: true, editable: false },
  kinopoiskHDId: { column: 'kinopoiskHdId', type: 'string', label: 'Kinopoisk HD ID', editable: true, maxLength: 128 },
  imdbId: { column: 'imdbId', type: 'string', label: 'IMDb ID', editable: true, maxLength: 64 },
  nameRu: { column: 'nameRu', type: 'text', label: 'Название (RU)', editable: true },
  nameEn: { column: 'nameEn', type: 'text', label: 'Название (EN)', editable: true },
  nameOriginal: { column: 'nameOriginal', type: 'text', label: 'Оригинальное название', editable: true },
  type: { column: 'type', type: 'string', label: 'Тип', editable: true, maxLength: 64 },
  year: { column: 'year', type: 'int', label: 'Год', editable: true },
  startYear: { column: 'startYear', type: 'int', label: 'Год начала', editable: true },
  endYear: { column: 'endYear', type: 'int', label: 'Год окончания', editable: true },
  filmLength: { column: 'filmLength', type: 'int', label: 'Длительность, мин', editable: true },
  slogan: { column: 'slogan', type: 'text', label: 'Слоган', editable: true },
  description: { column: 'description', type: 'text', label: 'Описание', editable: true },
  shortDescription: { column: 'shortDescription', type: 'text', label: 'Краткое описание', editable: true },
  editorAnnotation: { column: 'editorAnnotation', type: 'text', label: 'Аннотация редактора', editable: true },
  ratingKinopoisk: { column: 'ratingKinopoisk', type: 'float', label: 'Рейтинг Кинопоиска', editable: true },
  ratingKinopoiskVoteCount: { column: 'ratingKinopoiskVotes', type: 'int', label: 'Голосов за рейтинг КП', editable: true },
  ratingImdb: { column: 'ratingImdb', type: 'float', label: 'Рейтинг IMDb', editable: true },
  ratingImdbVoteCount: { column: 'ratingImdbVotes', type: 'int', label: 'Голосов за рейтинг IMDb', editable: true },
  ratingFilmCritics: { column: 'ratingFilmCritics', type: 'float', label: 'Рейтинг кинокритиков', editable: true },
  ratingAgeLimits: { column: 'ratingAgeLimits', type: 'string', label: 'Возрастной рейтинг', editable: true, maxLength: 32 },
  ratingMpaa: { column: 'ratingMpaa', type: 'string', label: 'Рейтинг MPAA', editable: true, maxLength: 32 },
  posterUrl: { column: 'posterUrl', type: 'text', label: 'Постер', editable: true },
  posterUrlPreview: { column: 'posterUrlPreview', type: 'text', label: 'Превью постера', editable: true },
  coverUrl: { column: 'coverUrl', type: 'text', label: 'Обложка', editable: true },
  logoUrl: { column: 'logoUrl', type: 'text', label: 'Логотип', editable: true },
  webUrl: { column: 'webUrl', type: 'text', label: 'Страница источника', editable: true },
  serial: { column: 'serial', type: 'boolean', label: 'Сериал', editable: true },
  shortFilm: { column: 'shortFilm', type: 'boolean', label: 'Короткометражка', editable: true },
  completed: { column: 'completed', type: 'boolean', label: 'Завершён', editable: true },
  hasImax: { column: 'hasImax', type: 'boolean', label: 'IMAX', editable: true },
  has3D: { column: 'has3D', type: 'boolean', label: '3D', editable: true },
} as const satisfies Record<string, FilmFieldDefinition>;

export type FilmApiField = keyof typeof FILM_FIELD_MAP;

/**
 * Списки стран/жанров нормализуются в отдельные таблицы film_countries / film_genres.
 * Ключ — поле в JSON, arrayKey — ключ внутри элемента массива.
 */
export const FILM_ARRAY_MAP = {
  countries: { target: 'countries', valueKey: 'country', label: 'Страны' },
  genres: { target: 'genres', valueKey: 'genre', label: 'Жанры' },
} as const satisfies Record<string, { target: string; valueKey: string; label: string }>;

export type FilmArrayField = keyof typeof FILM_ARRAY_MAP;
