import {
  ArrowLeftOutlined,
  CloudUploadOutlined,
  ExportOutlined,
  LockOutlined,
  UnlockOutlined,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Skeleton, Space, Tabs, Tag, Tooltip } from 'antd';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import type { FilmDetail } from '../api/types';
import { BlockFilmModal } from '../components/BlockFilmModal';
import { FilmAttributesTab } from '../components/film/FilmAttributesTab';
import { FilmGeneralTab } from '../components/film/FilmGeneralTab';
import { FilmImportModal } from '../components/film/FilmImportModal';
import { FilmRawTab } from '../components/film/FilmRawTab';
import { FilmRelationsTab } from '../components/film/FilmRelationsTab';
import { FilmResourcesTab } from '../components/film/FilmResourcesTab';
import { FilmCover, SourceTag } from '../components/ui';
import { formatRating } from '../utils/format';

export const FilmDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [importOpen, setImportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);

  const filmQuery = useQuery<FilmDetail>({
    queryKey: ['film', id],
    queryFn: () => api.get<FilmDetail>(`/admin/films/${id}`),
    enabled: Boolean(id),
  });

  const refreshFilm = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['film', id] }),
      queryClient.invalidateQueries({ queryKey: ['admin-films'] }),
      queryClient.invalidateQueries({ queryKey: ['metrics-overview'] }),
    ]);
  };

  const backButton = (
    <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate('/films')} style={{ marginBottom: 12, marginLeft: -8 }}>
      К списку фильмов
    </Button>
  );

  if (filmQuery.isLoading) {
    return (
      <>
        {backButton}
        <Card className="section-card">
          <Skeleton active paragraph={{ rows: 12 }} />
        </Card>
      </>
    );
  }

  if (filmQuery.isError || !filmQuery.data) {
    return (
      <>
        {backButton}
        <Alert
          type="error"
          showIcon
          message="Не удалось загрузить карточку фильма"
          description="Фильм не найден или API временно недоступен."
          action={
            <Button size="small" onClick={() => void filmQuery.refetch()}>
              Повторить
            </Button>
          }
        />
      </>
    );
  }

  const film = filmQuery.data;
  const title = film.nameRu || film.nameEn || film.nameOriginal || `KP ${film.kinopoiskId}`;
  const altTitles = [film.nameEn, film.nameOriginal].filter((value): value is string => Boolean(value) && value !== title);
  const genreTags = film.genres;
  const countryTags = film.countries;

  return (
    <>
      {backButton}

      <div className="film-hero">
        <FilmCover url={film.posterUrlPreview || film.posterUrl} name={title} size="hero" />
        <div className="film-hero-main">
          <div className="page-kicker">Карточка фильма</div>
          <h1>{title}</h1>
          {altTitles.length > 0 && <div className="film-hero-alt">{altTitles.join(' · ')}</div>}
          <div className="film-meta-row">
            <span className="mono">KP {film.kinopoiskId}</span>
            {film.year && <span>{film.year}</span>}
            {film.type && <Tag>{film.type}</Tag>}
            {film.filmLength && <span>{film.filmLength} мин</span>}
            {film.ratingKinopoisk !== null && <span>КП {formatRating(film.ratingKinopoisk)}</span>}
            {film.imdbId && <span className="mono">{film.imdbId}</span>}
          </div>

          <div className="tag-row">
            {countryTags.map((country) => (
              <Tag key={country}>{country}</Tag>
            ))}
            {genreTags.map((genre) => (
              <Tag color="cyan" key={genre}>
                {genre}
              </Tag>
            ))}
          </div>

          <div className="tag-row">
            <SourceTag source={film.source} />
            {film.isBlocked ? (
              <Tooltip title={film.blockedReason || 'Причина не указана'}>
                <Tag color="red">Заблокирован</Tag>
              </Tooltip>
            ) : (
              <Tag color="green">Опубликован</Tag>
            )}
            <Tag>fieldOverrides: {film.fieldOverrides.length}</Tag>
            {film.sourceVersion && <Tag color="geekblue">{film.sourceVersion}</Tag>}
          </div>

          <Space wrap style={{ marginTop: 18 }}>
            <Button type="primary" icon={<CloudUploadOutlined />} onClick={() => setImportOpen(true)}>
              Импорт JSON
            </Button>
            <Button
              danger={!film.isBlocked}
              icon={film.isBlocked ? <UnlockOutlined /> : <LockOutlined />}
              onClick={() => setBlockOpen(true)}
            >
              {film.isBlocked ? 'Разблокировать' : 'Блокировать'}
            </Button>
            {film.webUrl && (
              <Button icon={<ExportOutlined />} href={film.webUrl} target="_blank" rel="noreferrer">
                Страница источника
              </Button>
            )}
          </Space>
        </div>
      </div>

      <div className="glass-panel" style={{ padding: '20px 22px 10px' }}>
        <Tabs
          className="detail-tabs"
          defaultActiveKey="general"
          items={[
            {
              key: 'general',
              label: 'Основное',
              children: <FilmGeneralTab film={film} onChanged={refreshFilm} />,
            },
            {
              key: 'raw',
              label: 'Сырые данные',
              children: <FilmRawTab film={film} onChanged={refreshFilm} />,
            },
            {
              key: 'resources',
              label: `Ресурсы для просмотра (${film.resources.length})`,
              children: <FilmResourcesTab film={film} onChanged={refreshFilm} />,
            },
            {
              key: 'relations',
              label: `Связанные страницы (${film.relations.length})`,
              children: <FilmRelationsTab film={film} onChanged={refreshFilm} />,
            },
            {
              key: 'attributes',
              label: `Доп. атрибуты (${film.attributes.length})`,
              children: <FilmAttributesTab film={film} onChanged={refreshFilm} />,
            },
          ]}
        />
      </div>

      <FilmImportModal
        open={importOpen}
        film={film}
        onClose={() => setImportOpen(false)}
        onImported={refreshFilm}
      />
      <BlockFilmModal
        film={
          blockOpen
            ? {
                id: film.id,
                nameRu: film.nameRu,
                nameEn: film.nameEn,
                kinopoiskId: film.kinopoiskId,
                isBlocked: film.isBlocked,
              }
            : null
        }
        onClose={() => setBlockOpen(false)}
      />
    </>
  );
};
