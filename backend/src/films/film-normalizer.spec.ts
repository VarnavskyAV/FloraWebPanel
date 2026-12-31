import { diffFilm, normalizeFilmPayload } from './film-normalizer';

const matrixRaw = {
  kinopoiskId: 301,
  kinopoiskHDId: '4824a95e',
  imdbId: 'tt0133093',
  nameRu: 'Матрица',
  nameEn: 'The Matrix',
  nameOriginal: 'The Matrix',
  posterUrl: 'https://example.com/poster.jpg',
  reviewsCount: 293,
  ratingGoodReview: 88.9,
  ratingKinopoisk: 8.5,
  ratingKinopoiskVoteCount: 524108,
  ratingImdb: 8.7,
  ratingImdbVoteCount: 1729087,
  ratingFilmCritics: 7.8,
  webUrl: 'https://www.kinopoisk.ru/film/301/',
  year: 1999,
  filmLength: 136,
  slogan: 'Добро пожаловать в реальный мир',
  description: 'Хакер discovers the truth.',
  isTicketsAvailable: false,
  productionStatus: 'POST_PRODUCTION',
  type: 'FILM',
  ratingMpaa: 'r',
  ratingAgeLimits: 'age16',
  hasImax: false,
  has3D: false,
  lastSync: '2021-07-29T20:07:49',
  countries: [{ country: 'США' }],
  genres: [{ genre: 'фантастика' }, { genre: 'боевик' }, { genre: 'фантастика' }],
  serial: false,
  shortFilm: false,
  completed: false,
};

describe('normalizeFilmPayload', () => {
  it('maps the documented Kinopoisk fields and normalizes countries/genres', () => {
    const result = normalizeFilmPayload(matrixRaw);

    expect(result.data.kinopoiskId).toBe(301n);
    expect(result.data.nameRu).toBe('Матрица');
    expect(result.data.ratingKinopoisk).toBe(8.5);
    expect(result.data.ratingKinopoiskVotes).toBe(524108);
    expect(result.data.ratingImdbVotes).toBe(1729087);
    expect(result.data.ratingFilmCritics).toBe(7.8);
    expect(result.data.type).toBe('FILM');
    expect(result.data.year).toBe(1999);
    expect(result.data.hasImax).toBe(false);
    expect(result.data.imdbId).toBe('tt0133093');
    expect(result.countries).toEqual(['США']);
    expect(result.genres).toEqual(['фантастика', 'боевик']);
    expect(result.warnings).toEqual([]);

    // Рейтинги/поля вне нормализованной схемы не теряются в data, но и не попадают в колонки:
    // они остаются в raw_json, который сохраняет импорт.
    expect(result.data.reviewsCount).toBeUndefined();
    expect(result.data.ratingAwait).toBeUndefined();
  });

  it('soft-validates invalid values without throwing and reports warnings', () => {
    const raw = {
      ...matrixRaw,
      ratingKinopoisk: 'not-a-number',
      year: 'unknown',
      serial: 'yes',
      kinopoiskHDId: 'x'.repeat(200),
      countries: 'США',
      genres: [{ genre: 'фантастика' }, { wrong: 'боевик' }, null],
    };
    const result = normalizeFilmPayload(raw);

    expect(result.data.ratingKinopoisk).toBeUndefined();
    expect(result.data.year).toBeUndefined();
    expect(result.data.serial).toBeUndefined();
    expect(result.data.kinopoiskHDId).toBeUndefined();
    expect(result.countriesProvided).toBe(false);
    expect(result.countries).toBeUndefined();
    expect(result.genres).toEqual(['фантастика']);
    expect(result.warnings.join('\n')).toContain('ratingKinopoisk');
    expect(result.warnings.some((warning) => warning.includes('kinopoiskHDId'))).toBe(true);
    expect(result.warnings.some((warning) => warning.includes('Страны'))).toBe(true);
    expect(result.warnings.some((warning) => warning.includes('некорректных'))).toBe(true);
  });

  it('accepts null/omitted optional fields and numeric string IDs without clearing data', () => {
    const result = normalizeFilmPayload({
      kinopoiskId: '301',
      nameRu: null,
      ratingImdb: null,
      slogan: '',
    });
    expect(result.data).toEqual({ kinopoiskId: 301n });
    expect(result.warnings.length).toBe(1); // null не warning; пустой slogan — warning
  });
});

describe('diffFilm — защита ручных правок при resync', () => {
  const normalized = normalizeFilmPayload(matrixRaw);
  const baseExisting = {
    ...normalized.data,
    id: '00000000-0000-4000-8000-000000000001',
    source: 'KINOPOISK',
    fieldOverrides: [] as string[],
    rawJson: matrixRaw as unknown,
    countries: ['США'],
    genres: ['боевик', 'фантастика'],
  };

  it('does not update anything when raw JSON is identical', () => {
    const diff = diffFilm(baseExisting, normalized, matrixRaw);
    expect(diff.updates).toEqual({});
    expect(diff.changedFields).toEqual([]);
    expect(diff.rawChanged).toBe(false);
    expect(diff.countriesChanged).toBe(false);
    expect(diff.genresChanged).toBe(false);
    expect(diff.lockedFields).toEqual([]);
  });

  it('updates changed normalized fields for a regular Kinopoisk card', () => {
    const changedRaw = { ...matrixRaw, nameRu: 'Матрица (переиздание)', ratingKinopoisk: 8.6 };
    const diff = diffFilm(baseExisting, normalizeFilmPayload(changedRaw), changedRaw);
    expect(diff.manualLocked).toBe(false);
    expect(diff.updates).toEqual({ nameRu: 'Матрица (переиздание)', ratingKinopoisk: 8.6 });
    expect(diff.changedFields).toEqual(['nameRu', 'ratingKinopoisk']);
    expect(diff.rawChanged).toBe(true);
  });

  it('never overwrites fields listed in fieldOverrides (source=mixed)', () => {
    const existing = { ...baseExisting, source: 'MIXED', fieldOverrides: ['nameRu'] };
    const changedRaw = { ...matrixRaw, nameRu: 'Не должна примениться', ratingKinopoisk: 9.1 };
    const diff = diffFilm(existing, normalizeFilmPayload(changedRaw), changedRaw);
    expect(diff.updates).toEqual({ ratingKinopoisk: 9.1 });
    expect(diff.lockedFields).toContain('nameRu');
    expect(diff.rawChanged).toBe(true);
  });

  it('updates raw_json marker but no normalized fields when source=manual', () => {
    const existing = { ...baseExisting, source: 'MANUAL', fieldOverrides: [] as string[] };
    const changedRaw = { ...matrixRaw, nameRu: 'Другое имя', countries: [{ country: 'Германия' }] };
    const diff = diffFilm(existing, normalizeFilmPayload(changedRaw), changedRaw);
    expect(diff.manualLocked).toBe(true);
    expect(diff.updates).toEqual({});
    expect(diff.countriesChanged).toBe(false);
    expect(diff.lockedFields).toEqual(
      expect.arrayContaining(['nameRu', 'countries', 'genres']),
    );
    expect(diff.rawChanged).toBe(true);
  });
});
