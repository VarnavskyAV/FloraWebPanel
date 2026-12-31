import { bigIntToJson } from '../common/value-parsers';

type FavoriteRow = {
  id: string;
  filmId: bigint;
  title: string;
  posterUrl: string | null;
  type: string | null;
  addedAt: Date;
  isFavorite: boolean;
  updatedAt: Date;
};

export const toFavoriteDto = (row: FavoriteRow) => ({
  id: row.id,
  filmId: bigIntToJson(row.filmId),
  title: row.title,
  posterUrl: row.posterUrl,
  type: row.type,
  addedAt: row.addedAt,
  isFavorite: row.isFavorite,
  updatedAt: row.updatedAt,
});

type HistoryRow = {
  id: string;
  filmId: bigint;
  title: string;
  posterUrl: string | null;
  progressSeconds: number;
  totalDurationSeconds: number;
  status: string;
  type: string | null;
  lastWatchedAt: Date;
  updatedAt: Date;
};

export const toWatchHistoryDto = (row: HistoryRow) => ({
  id: row.id,
  filmId: bigIntToJson(row.filmId),
  title: row.title,
  posterUrl: row.posterUrl,
  progressSeconds: row.progressSeconds,
  totalDurationSeconds: row.totalDurationSeconds,
  status: row.status,
  type: row.type,
  lastWatchedAt: row.lastWatchedAt,
  updatedAt: row.updatedAt,
});

type ResumeRow = {
  id: string;
  movieId: bigint;
  title: string;
  seasonIndex: number;
  episodeIndex: number;
  positionMs: number;
  durationMs: number;
  translation: string | null;
  isFinished: boolean;
  wasPlaying: boolean;
  updatedAt: Date;
};

export const toResumePointDto = (row: ResumeRow) => ({
  id: row.id,
  movieId: bigIntToJson(row.movieId),
  title: row.title,
  seasonIndex: row.seasonIndex,
  episodeIndex: row.episodeIndex,
  positionMs: row.positionMs,
  durationMs: row.durationMs,
  translation: row.translation,
  isFinished: row.isFinished,
  wasPlaying: row.wasPlaying,
  updatedAt: row.updatedAt,
});


