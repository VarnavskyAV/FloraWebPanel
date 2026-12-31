export const ALLOHA_LIST_TYPES = ['movie', 'serial'] as const;
export type AllohaListType = (typeof ALLOHA_LIST_TYPES)[number];

/** Версия источника, которая пишется в films.source_version и film_import_log. */
export const ALLOHA_SOURCE_VERSION = 'alloha.tv';

/** Верхняя граница kinopoiskId, которую принимают существующие DTO и колонки BIGINT. */
export const MAX_KINOPOISK_ID = 2_147_483_647;

/** Максимум страниц за одно добавление в очередь. */
export const MAX_ALLOHA_ENQUEUE_PAGES = 5000;

/** Максимальный номер страницы, который принимаем от администратора. */
export const MAX_ALLOHA_PAGE = 1_000_000;

export const isAllohaListType = (value: unknown): value is AllohaListType =>
  typeof value === 'string' && (ALLOHA_LIST_TYPES as readonly string[]).includes(value);
