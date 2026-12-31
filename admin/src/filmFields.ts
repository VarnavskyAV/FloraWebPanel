import type { FilmCore } from './api/types';

export type FilmFieldKind = 'text' | 'textarea' | 'integer' | 'float' | 'switch' | 'image' | 'tags';

export interface FilmFormField {
  key: Exclude<keyof FilmCore, 'id' | 'kinopoiskId'>;
  label: string;
  kind: FilmFieldKind;
  maxLength?: number;
  placeholder?: string;
}

export interface FilmFormGroup {
  title: string;
  description?: string;
  fields: FilmFormField[];
}

/** Форма «Основное» повторяет FILM_FIELD_MAP backend; все эти поля доступны в PATCH /admin/films/:id. */
export const FILM_FORM_GROUPS: FilmFormGroup[] = [
  {
    title: 'Названия и идентификаторы',
    fields: [
      { key: 'nameRu', label: 'Название (RU)', kind: 'text' },
      { key: 'nameEn', label: 'Название (EN)', kind: 'text' },
      { key: 'nameOriginal', label: 'Оригинальное название', kind: 'text' },
      { key: 'type', label: 'Тип', kind: 'text', maxLength: 64, placeholder: 'FILM, TV_SERIES…' },
      { key: 'kinopoiskHdId', label: 'Kinopoisk HD ID', kind: 'text', maxLength: 128 },
      { key: 'imdbId', label: 'IMDb ID', kind: 'text', maxLength: 64 },
      { key: 'year', label: 'Год', kind: 'integer' },
      { key: 'startYear', label: 'Год начала', kind: 'integer' },
      { key: 'endYear', label: 'Год окончания', kind: 'integer' },
      { key: 'filmLength', label: 'Длительность, мин', kind: 'integer' },
    ],
  },
  {
    title: 'Описание',
    fields: [
      { key: 'slogan', label: 'Слоган', kind: 'text' },
      { key: 'shortDescription', label: 'Краткое описание', kind: 'textarea' },
      { key: 'description', label: 'Описание', kind: 'textarea' },
      { key: 'editorAnnotation', label: 'Аннотация редактора', kind: 'textarea' },
    ],
  },
  {
    title: 'Рейтинги и возраст',
    fields: [
      { key: 'ratingKinopoisk', label: 'Рейтинг Кинопоиска', kind: 'float' },
      { key: 'ratingKinopoiskVotes', label: 'Голосов за рейтинг КП', kind: 'integer' },
      { key: 'ratingImdb', label: 'Рейтинг IMDb', kind: 'float' },
      { key: 'ratingImdbVotes', label: 'Голосов за рейтинг IMDb', kind: 'integer' },
      { key: 'ratingFilmCritics', label: 'Рейтинг кинокритиков', kind: 'float' },
      { key: 'ratingAgeLimits', label: 'Возрастной рейтинг', kind: 'text', maxLength: 32, placeholder: 'age16' },
      { key: 'ratingMpaa', label: 'Рейтинг MPAA', kind: 'text', maxLength: 32, placeholder: 'r' },
    ],
  },
  {
    title: 'Медиа и ссылки',
    fields: [
      { key: 'posterUrl', label: 'Постер', kind: 'image' },
      { key: 'posterUrlPreview', label: 'Превью постера', kind: 'image' },
      { key: 'coverUrl', label: 'Обложка', kind: 'image' },
      { key: 'logoUrl', label: 'Логотип', kind: 'image' },
      { key: 'webUrl', label: 'Страница источника', kind: 'text' },
    ],
  },
  {
    title: 'Флаги',
    fields: [
      { key: 'serial', label: 'Сериал', kind: 'switch' },
      { key: 'shortFilm', label: 'Короткометражка', kind: 'switch' },
      { key: 'completed', label: 'Завершён', kind: 'switch' },
      { key: 'hasImax', label: 'IMAX', kind: 'switch' },
      { key: 'has3D', label: '3D', kind: 'switch' },
    ],
  },
  {
    title: 'Страны и жанры',
    description: 'Нормализованные списки. Их изменение также защищается от resync через fieldOverrides.',
    fields: [
      { key: 'countries', label: 'Страны', kind: 'tags' },
      { key: 'genres', label: 'Жанры', kind: 'tags' },
    ],
  },
];

export const ALL_FORM_FIELDS: FilmFormField[] = FILM_FORM_GROUPS.flatMap((group) => group.fields);

/** Подписи для diff-таблицы импорта: все колонки FILM_FIELD_MAP + служебные. */
export const FILM_FIELD_LABELS: Record<string, string> = {
  kinopoiskId: 'Kinopoisk ID',
  ...Object.fromEntries(ALL_FORM_FIELDS.map((field) => [field.key, field.label])),
  countries: 'Страны',
  genres: 'Жанры',
  rawJson: 'raw JSON',
  sourceVersion: 'Версия источника',
  fieldOverrides: 'Ручные переопределения',
  isBlocked: 'Блокировка',
  blockedReason: 'Причина блокировки',
};

export const RESOURCE_TYPE_OPTIONS = [
  { value: 'stream', label: 'stream — поток' },
  { value: 'page', label: 'page — страница' },
  { value: 'trailer', label: 'trailer — трейлер' },
  { value: 'buy', label: 'buy — покупка' },
  { value: 'rent', label: 'rent — аренда' },
];

export const RELATION_TYPE_OPTIONS = [
  { value: 'related', label: 'related — связанный' },
  { value: 'sequel', label: 'sequel — сиквел' },
  { value: 'prequel', label: 'prequel — приквел' },
  { value: 'same_universe', label: 'same_universe — та же вселенная' },
  { value: 'external_page', label: 'external_page — внешняя страница' },
];
