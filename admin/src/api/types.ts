export type ApiRole = 'user' | 'moderator' | 'admin';
export type UserStatus = 'active' | 'blocked';
export type DeviceType = 'tv' | 'phone' | 'web';
export type FilmSource = 'kinopoisk' | 'manual' | 'mixed';

export interface AuthUser {
  id: string;
  email: string;
  nickname: string;
  avatarUri: string | null;
  role: ApiRole;
  status: UserStatus;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
  refreshExpiresAt: string;
  user: AuthUser;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface Device {
  id: string;
  userId: string | null;
  name: string;
  type: DeviceType;
  fingerprint: string | null;
  lastSeenAt: string;
  createdAt: string;
  user?: { id: string; email: string; nickname: string } | null;
}

export interface LinkCode {
  id: string;
  code: string;
  status: 'pending' | 'confirmed' | 'consumed' | 'expired' | 'cancelled';
  deviceId: string;
  device: { id: string; name: string; type: DeviceType; lastSeenAt: string };
  userId: string | null;
  user: { id: string; email: string; nickname: string } | null;
  expiresAt: string;
  confirmedAt: string | null;
  consumedAt: string | null;
  createdAt: string;
}

export interface ActivityCounts {
  activityEvents: number;
  sessions: number;
  favorites: number;
  watchHistory: number;
  resumePoints: number;
}

export interface User {
  id: string;
  email: string;
  nickname: string;
  avatarUri: string | null;
  role: ApiRole;
  status: UserStatus;
  blockReason: string | null;
  profileId: string | null;
  profileCreatedAt?: string | null;
  profileLastLoginAt?: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  updatedAt: string;
  devices?: Array<{
    id: string;
    name: string;
    type: DeviceType;
    fingerprint: string | null;
    lastSeenAt: string;
    createdAt: string;
  }>;
  /** Отображаемые счётчики с учётом ручной корректировки администратором. */
  counts?: ActivityCounts;
  /** Фактическое количество записей в БД (без корректировки). */
  baseCounts?: ActivityCounts;
  activityAdjusted?: boolean;
}

export interface UpdateUserPayload {
  nickname?: string;
  email?: string;
  avatarUri?: string | null;
  profileId?: string | null;
  lastLoginAt?: string | null;
  profileLastLoginAt?: string | null;
  profileCreatedAt?: string | null;
  counts?: Partial<ActivityCounts>;
}

export interface ResetUserResult {
  user: User;
  cleared: {
    linkCodes: number;
    activityEvents: number;
    sessions: number;
    favorites: number;
    watchHistory: number;
    resumePoints: number;
    refreshTokens: number;
    settings: number;
    appearance: number;
    devices: number;
  };
}

export interface FilmSummary {
  id: string;
  kinopoiskId: number | string;
  nameRu: string | null;
  nameEn: string | null;
  nameOriginal: string | null;
  year: number | null;
  type: string | null;
  posterUrl: string | null;
  posterUrlPreview: string | null;
  ratingKinopoisk: number | null;
  isBlocked?: boolean;
}

/** Нормализованная схема фильма (camelCase, как в публичном API). */
export interface FilmCore {
  id: string;
  kinopoiskId: number | string;
  kinopoiskHdId: string | null;
  imdbId: string | null;
  nameRu: string | null;
  nameEn: string | null;
  nameOriginal: string | null;
  type: string | null;
  year: number | null;
  startYear: number | null;
  endYear: number | null;
  filmLength: number | null;
  slogan: string | null;
  description: string | null;
  shortDescription: string | null;
  editorAnnotation: string | null;
  ratingKinopoisk: number | null;
  ratingKinopoiskVotes: number | null;
  ratingImdb: number | null;
  ratingImdbVotes: number | null;
  ratingFilmCritics: number | null;
  ratingAgeLimits: string | null;
  ratingMpaa: string | null;
  posterUrl: string | null;
  posterUrlPreview: string | null;
  coverUrl: string | null;
  logoUrl: string | null;
  webUrl: string | null;
  serial: boolean | null;
  shortFilm: boolean | null;
  completed: boolean | null;
  hasImax: boolean | null;
  has3D: boolean | null;
  countries: string[];
  genres: string[];
}

export interface FilmResource {
  id: string;
  provider: string;
  resourceType: 'stream' | 'page' | 'trailer' | 'buy' | 'rent';
  title: string | null;
  url: string;
  language: string | null;
  quality: string | null;
  isOfficial: boolean;
  isActive: boolean;
  priority: number;
  metadata: Record<string, unknown>;
  filmId?: string;
  createdBy?: string | null;
  creator?: { id: string; email: string; nickname: string } | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface FilmRelation {
  id: string;
  relationType: 'related' | 'sequel' | 'prequel' | 'same_universe' | 'external_page';
  targetFilmId: string | null;
  externalUrl: string | null;
  title: string | null;
  description: string | null;
  priority: number;
  metadata: Record<string, unknown>;
  targetFilm: FilmSummary | null;
  filmId?: string;
  createdBy?: string | null;
  creator?: { id: string; email: string; nickname: string } | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface FilmAttribute {
  id: string;
  filmId: string;
  key: string;
  value: unknown;
  createdAt: string;
  updatedAt: string;
}

export interface FilmAdminListItem extends FilmCore, FilmAdminMeta {}

export interface FilmAdminMeta {
  rawJson: unknown;
  source: FilmSource;
  sourceVersion: string | null;
  lastSyncAt: string | null;
  fieldOverrides: string[];
  isBlocked: boolean;
  blockedReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FilmDetail extends FilmAdminListItem {
  resources: FilmResource[];
  relations: FilmRelation[];
  attributes: FilmAttribute[];
}

export type ImportAction = 'created' | 'updated' | 'unchanged' | 'failed';

export interface ImportChange {
  field: string;
  label: string;
  from: unknown;
  to: unknown;
}

export interface ImportItem {
  index: number;
  kinopoiskId: number | string | null;
  action: ImportAction;
  filmId?: string;
  title?: string | null;
  sourceVersion?: string;
  error?: string;
  warnings: string[];
  changes: ImportChange[];
  rawChanged?: boolean;
  countriesChanged?: boolean;
  genresChanged?: boolean;
  lockedFields?: string[];
  previousSourceVersion?: string | null;
  sourceVersionChanged?: boolean;
}

export interface ImportResult {
  dryRun: boolean;
  sourceVersion: string;
  summary: { total: number; created: number; updated: number; unchanged: number; failed: number };
  items: ImportItem[];
}

export interface ResyncResult {
  film: FilmDetail;
  resync: {
    source: 'request' | 'kinopoisk_api' | 'stored_raw';
    warning: string | null;
    item: ImportItem;
  };
}

export interface ImportLogEntry {
  id: string;
  filmId: string | null;
  film: { id: string; nameRu: string | null; nameEn: string | null; kinopoiskId: number | string } | null;
  kinopoiskId: number | string | null;
  sourceVersion: string | null;
  payload: unknown;
  action: ImportAction;
  error: string | null;
  rowIndex: number | null;
  importedAt: string;
  importedBy: string | null;
  importer: { id: string; email: string; nickname: string } | null;
}

export interface CollectionSummary {
  id: string;
  title: string;
  description: string | null;
  isPublic: boolean;
  createdBy: string | null;
  creator: { id: string; email: string; nickname: string } | null;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CollectionItem {
  id: string;
  position: number;
  addedAt: string;
  film: FilmSummary & { isBlocked: boolean };
}

export interface CollectionDetail {
  id: string;
  title: string;
  description: string | null;
  isPublic: boolean;
  createdBy: string | null;
  creator: { id: string; email: string; nickname: string } | null;
  createdAt: string;
  updatedAt: string;
  items: CollectionItem[];
}

export interface BlocklistEntry {
  id: string;
  kinopoiskId: number | string;
  title: string | null;
  reason: string | null;
  isActive: boolean;
  createdBy: string | null;
  creator?: { id: string; email: string; nickname: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditEntry {
  id: string;
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: unknown;
  ipAddress: string | null;
  createdAt: string;
}

export interface MetricTopFilm {
  filmId: number | string;
  title: string;
  views: number;
}

export interface MetricsDay {
  date: string;
  dau: number;
  wau: number;
  mau: number;
  sessionsStarted: number;
  avgSessionDurationSeconds: number;
  eventsCount: number;
  newUsers: number;
  viewUsers: number;
  favoriteUsers: number;
  favoriteAdds: number;
  favoriteConversionRate: number;
  topFilms: MetricTopFilm[];
  computedAt: string;
}

export interface CohortRow {
  cohort: string;
  size: number;
  activeUsers: Array<number | null>;
  retention: Array<number | null>;
}

export interface MetricsOverview {
  generatedAt: string;
  days: number;
  latest: MetricsDay;
  series: MetricsDay[];
  totals: {
    users: number;
    films: number;
    blockedFilms: number;
    publicCollections: number;
    favorites: number;
    newUsersInPeriod: number;
    sessionsInPeriod: number;
    eventsInPeriod: number;
    favoriteAddsInPeriod: number;
  };
  topFilms: MetricTopFilm[];
  cohortRetention: CohortRow[];
}

export interface SystemInfo {
  version: string;
  environment: string;
  serverTime: string;
  publicUrl: string;
  apiBaseUrl: string;
  adminUrl: string;
  docs: { enabled: boolean; url: string; basicAuth: boolean };
  links: { minioPublicBucket: string; publicStorageBaseUrl: string; backupBucket: string };
  limits: { uploadMaxBytes: number; importMaxItems: number; eventMaxBatch: number };
  filmSourceVersion: string;
}

export type KinopoiskQueueStatus = 'pending' | 'processing' | 'done' | 'failed';

export interface KinopoiskSettings {
  autoEnabled: boolean;
  autoIntervalMinutes: number;
  autoBatchSize: number;
  autoDelayMs: number;
  autoMaxAttempts: number;
  lastAutoRunAt: string | null;
  imageProxyEnabled: boolean;
  imageProxyBaseUrl: string;
  apiKeyConfigured: boolean;
}

export interface KinopoiskQueueItem {
  id: string;
  kinopoiskId: number | string;
  status: KinopoiskQueueStatus;
  attempts: number;
  lastError: string | null;
  filmId: string | null;
  film: {
    id: string;
    nameRu: string | null;
    nameEn: string | null;
    kinopoiskId: number | string;
  } | null;
  requestedBy: string | null;
  requester: { id: string; email: string; nickname: string } | null;
  nextAttemptAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KinopoiskQueueList extends Paginated<KinopoiskQueueItem> {
  counts: { pending: number; processing: number; done: number; failed: number };
}

export interface KinopoiskEnqueueResult {
  requested: number;
  enqueued: number;
  skipped: number;
  refetch: boolean;
}

export type AllohaListType = 'movie' | 'serial';
export type AllohaQueueStatus = KinopoiskQueueStatus;

export interface AllohaSettings {
  token: string;
  tokenConfigured: boolean;
  autoEnabled: boolean;
  autoIntervalMinutes: number;
  autoPagesPerRun: number;
  autoDelayMs: number;
  autoMaxAttempts: number;
  autoList: AllohaListType;
  autoNextPage: number;
  lastAutoRunAt: string | null;
  autoStoppedReason: string | null;
}

export interface AllohaPageJob {
  id: string;
  listType: AllohaListType;
  page: number;
  status: AllohaQueueStatus;
  autoGenerated: boolean;
  attempts: number;
  lastError: string | null;
  counts: {
    fetched: number;
    created: number;
    updated: number;
    unchanged: number;
    failed: number;
    skipped: number;
  };
  nextPage: number | null;
  prevPage: number | null;
  endOfList: boolean;
  requestedBy: string | null;
  requester: { id: string; email: string; nickname: string } | null;
  nextAttemptAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AllohaQueueList extends Paginated<AllohaPageJob> {
  counts: { pending: number; processing: number; done: number; failed: number };
}

export interface AllohaEnqueueResult {
  list: AllohaListType;
  requested: number;
  enqueued: number;
  skipped: number;
  refetch: boolean;
}

export type FilmSubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface FilmSubmission {
  id: string;
  kinopoiskId: number | string | null;
  payload: unknown | null;
  note: string | null;
  status: FilmSubmissionStatus;
  submittedBy: string | null;
  submitter: { id: string; email: string; nickname: string } | null;
  reviewedBy: string | null;
  reviewer: { id: string; email: string; nickname: string } | null;
  reviewComment: string | null;
  filmId: string | null;
  film: { id: string; nameRu: string | null; nameEn: string | null; kinopoiskId: number | string } | null;
  createdAt: string;
  updatedAt: string;
  reviewedAt: string | null;
}

export interface FilmSubmissionApproveResult {
  submission: FilmSubmission;
  import: ImportResult;
}
