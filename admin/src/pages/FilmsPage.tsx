import { CloudUploadOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Input,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  type TableProps,
} from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { FilmAdminListItem, FilmSource, Paginated } from '../api/types';
import { BlockFilmModal, type BlockableFilm } from '../components/BlockFilmModal';
import { ErrorPanel, FilmCover, PageHead, SourceTag } from '../components/ui';
import { formatDateTime, formatNumber, formatRating } from '../utils/format';

const SOURCE_OPTIONS: Array<{ value: FilmSource; label: string }> = [
  { value: 'kinopoisk', label: 'Kinopoisk' },
  { value: 'mixed', label: 'Mixed' },
  { value: 'manual', label: 'Manual' },
];

const STATUS_OPTIONS = [
  { value: 'published', label: 'Опубликованные' },
  { value: 'blocked', label: 'Заблокированные' },
];

export const FilmsPage = () => {
  const navigate = useNavigate();
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'published' | 'blocked' | undefined>();
  const [source, setSource] = useState<FilmSource | undefined>();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [blockTarget, setBlockTarget] = useState<BlockableFilm | null>(null);

  const query = useQuery<Paginated<FilmAdminListItem>>({
    queryKey: ['admin-films', { q, status, source, page, limit }],
    queryFn: () =>
      api.get<Paginated<FilmAdminListItem>>('/admin/films', {
        params: {
          q: q || undefined,
          blocked: status === undefined ? undefined : status === 'blocked',
          source,
          page,
          limit,
        },
      }),
  });

  const columns: TableProps<FilmAdminListItem>['columns'] = [
    {
      title: 'Фильм',
      key: 'film',
      width: 330,
      render: (_, record) => (
        <div className="poster-cell">
          <FilmCover
            url={record.posterUrlPreview || record.posterUrl}
            name={record.nameRu || record.nameEn}
            size="table"
          />
          <div style={{ minWidth: 0 }}>
            <div className="cell-title cell-ellipsis">
              {record.nameRu || record.nameEn || record.nameOriginal || 'Без названия'}
            </div>
            <div className="cell-sub cell-ellipsis">
              {[record.nameOriginal, record.nameEn].filter(Boolean).join(' · ') || `KP ${record.kinopoiskId}`}
            </div>
            <div className="cell-sub mono">KP {record.kinopoiskId}</div>
          </div>
        </div>
      ),
    },
    {
      title: 'Год / тип',
      key: 'year',
      width: 130,
      render: (_, record) => (
        <div>
          <div className="cell-title">{record.year ?? '—'}</div>
          <div className="cell-sub">{record.type || '—'}</div>
        </div>
      ),
    },
    {
      title: 'Рейтинг КП',
      dataIndex: 'ratingKinopoisk',
      key: 'ratingKinopoisk',
      width: 110,
      render: (value: number | null) => (
        <strong style={{ color: value !== null && value >= 7 ? '#6bf0b7' : '#e8f4ef', fontVariantNumeric: 'tabular-nums' }}>
          {formatRating(value)}
        </strong>
      ),
    },
    {
      title: 'Жанры',
      key: 'genres',
      width: 220,
      render: (_, record) => (
        <Space size={[4, 4]} wrap>
          {record.genres.slice(0, 3).map((genre) => (
            <Tag key={genre}>{genre}</Tag>
          ))}
          {record.genres.length > 3 && <span className="faint">+{record.genres.length - 3}</span>}
          {record.genres.length === 0 && <span className="faint">—</span>}
        </Space>
      ),
    },
    {
      title: 'Источник',
      dataIndex: 'source',
      key: 'source',
      width: 115,
      render: (value: FilmAdminListItem['source']) => <SourceTag source={value} />,
    },
    {
      title: 'Статус',
      key: 'blocked',
      width: 170,
      render: (_, record) =>
        record.isBlocked ? (
          <Tooltip title={record.blockedReason || 'Причина не указана'}>
            <Tag color="red">Заблокирован</Tag>
          </Tooltip>
        ) : (
          <Tag color="green">Опубликован</Tag>
        ),
    },
    {
      title: 'Синхронизация',
      dataIndex: 'lastSyncAt',
      key: 'lastSyncAt',
      width: 165,
      render: (value: string | null) => <span className="muted">{formatDateTime(value)}</span>,
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 190,
      fixed: 'right',
      render: (_, record) => (
        <Space size={4}>
          <Button size="small" type="primary" ghost onClick={() => navigate(`/films/${record.id}`)}>
            Открыть
          </Button>
          <Button
            size="small"
            danger={!record.isBlocked}
            onClick={() =>
              setBlockTarget({
                id: record.id,
                nameRu: record.nameRu,
                nameEn: record.nameEn,
                kinopoiskId: record.kinopoiskId,
                isBlocked: record.isBlocked,
              })
            }
          >
            {record.isBlocked ? 'Разблокировать' : 'Блокировать'}
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <>
      <PageHead
        kicker="Каталог"
        title="Фильмы"
        description="Нормализованные карточки, импортированные из Кинопоиска. Карточка хранит три слоя: raw_json, нормализованные поля и расширения — ресурсы, связи и атрибуты."
        actions={
          <>
            <Button type="primary" icon={<CloudUploadOutlined />} onClick={() => navigate('/films/import')}>
              Импорт фильмов
            </Button>
            <Button icon={<ReloadOutlined />} loading={query.isFetching} onClick={() => void query.refetch()}>
              Обновить
            </Button>
          </>
        }
      />

      {query.isError && <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />}

      <div className="filter-bar">
        <Input.Search
          allowClear
          prefix={<SearchOutlined className="muted" />}
          placeholder="Название, kinopoiskId или IMDb ID"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          onSearch={(value) => {
            setQ(value.trim());
            setPage(1);
          }}
          style={{ maxWidth: 380 }}
        />
        <Select
          allowClear
          placeholder="Все статусы"
          options={STATUS_OPTIONS}
          value={status}
          style={{ width: 190 }}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
        <Select<FilmSource>
          allowClear
          placeholder="Любой источник"
          options={SOURCE_OPTIONS}
          value={source}
          style={{ width: 180 }}
          onChange={(value) => {
            setSource(value);
            setPage(1);
          }}
        />
        <span style={{ flex: 1 }} />
        <span className="faint" style={{ fontSize: 12 }}>
          <PlusOutlined style={{ marginRight: 6 }} />
          Найдено: {formatNumber(query.data?.total)}
        </span>
      </div>

      <Table<FilmAdminListItem>
        className="card-table"
        rowKey="id"
        columns={columns}
        dataSource={query.data?.items ?? []}
        loading={query.isLoading}
        scroll={{ x: 1320 }}
        pagination={{
          current: page,
          pageSize: limit,
          total: query.data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50],
          showTotal: (total) => `Всего фильмов: ${total}`,
          onChange: (nextPage, nextLimit) => {
            setPage(nextPage);
            setLimit(nextLimit);
          },
        }}
      />

      <BlockFilmModal film={blockTarget} onClose={() => setBlockTarget(null)} />
    </>
  );
};

