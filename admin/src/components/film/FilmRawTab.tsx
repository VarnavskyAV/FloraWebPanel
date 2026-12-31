import { CopyOutlined, SyncOutlined } from '@ant-design/icons';
import { useMutation } from '@tanstack/react-query';
import { Alert, App, Button, Space, Tag, Typography } from 'antd';
import { useState } from 'react';
import { api, errorMessage } from '../../api/client';
import type { FilmDetail, ImportResult, ResyncResult } from '../../api/types';
import { formatDateTime, importActionColor, importActionLabel } from '../../utils/format';

const RESYNC_SOURCE_LABELS: Record<ResyncResult['resync']['source'], string> = {
  request: 'JSON из тела запроса',
  kinopoisk_api: 'свежий JSON из API Кинопоиска',
  stored_raw: 'сохранённый raw_json',
};

const countKeys = (value: unknown): string => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return '—';
  return Object.keys(value as Record<string, unknown>).length.toString();
};

export const FilmRawTab = ({
  film,
  onChanged,
}: {
  film: FilmDetail;
  onChanged: () => Promise<void> | void;
}) => {
  const { message } = App.useApp();
  const [lastResync, setLastResync] = useState<{
    source: ResyncResult['resync']['source'];
    warning: string | null;
    item: ImportResult['items'][number];
  } | null>(null);
  const rawText = film.rawJson === null || film.rawJson === undefined ? null : JSON.stringify(film.rawJson, null, 2);

  const resyncMutation = useMutation({
    mutationFn: () => api.post<ResyncResult>(`/admin/films/${film.id}/resync`, {}),
    onSuccess: async (data) => {
      const item = data.resync.item;
      setLastResync({ source: data.resync.source, warning: data.resync.warning, item });
      message.success(`Resync: ${importActionLabel[item.action].toLowerCase()}`);
      await onChanged();
    },
    onError: (error) => message.error(errorMessage(error, 'Resync не выполнен')),
  });

  const copyRaw = async () => {
    if (!rawText) return;
    try {
      await navigator.clipboard.writeText(rawText);
      message.success('raw_json скопирован в буфер обмена');
    } catch {
      message.error('Браузер не дал доступ к буферу обмена');
    }
  };

  return (
    <>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Сырые данные из источника"
        description={
          <span>
            raw_json обновляется при каждом импорте всегда, даже в режиме source=manual. Resync заново
            применяет FILM_FIELD_MAP к raw_json (или к свежему ответу Кинопоиска, если на сервере задан
            KINOPOISK_API_TOKEN). Ручные правки при этом не затираются.
          </span>
        }
      />

      <div className="meta-grid">
        <div className="meta-tile">
          <div className="meta-tile-label">source</div>
          <div className="meta-tile-value">{film.source}</div>
        </div>
        <div className="meta-tile">
          <div className="meta-tile-label">source_version</div>
          <div className="meta-tile-value mono">{film.sourceVersion || '—'}</div>
        </div>
        <div className="meta-tile">
          <div className="meta-tile-label">last_sync_at</div>
          <div className="meta-tile-value">{formatDateTime(film.lastSyncAt)}</div>
        </div>
        <div className="meta-tile">
          <div className="meta-tile-label">Ключей в raw_json</div>
          <div className="meta-tile-value">{countKeys(film.rawJson)}</div>
        </div>
      </div>

      <Space wrap style={{ marginBottom: 12 }}>
        <Button
          type="primary"
          icon={<SyncOutlined />}
          loading={resyncMutation.isPending}
          onClick={() => resyncMutation.mutate()}
        >
          Resync
        </Button>
        <Button icon={<CopyOutlined />} onClick={() => void copyRaw()} disabled={!rawText}>
          Копировать raw_json
        </Button>
        <span className="field-hint" style={{ alignSelf: 'center' }}>
          Resync не удаляет фильм и не меняет публичность — он только пересчитывает нормализованные поля.
        </span>
      </Space>

      {lastResync && (
        <Alert
          type={lastResync.warning || lastResync.item.action === 'failed' ? 'warning' : 'success'}
          showIcon
          closable
          onClose={() => setLastResync(null)}
          style={{ marginBottom: 12 }}
          message={
            <span>
              Resync выполнен ({RESYNC_SOURCE_LABELS[lastResync.source]}):{' '}
              <Tag color={importActionColor[lastResync.item.action]}>
                {importActionLabel[lastResync.item.action]}
              </Tag>
              {lastResync.item.warnings.length > 0 && ` · предупреждений: ${lastResync.item.warnings.length}`}
              {lastResync.item.lockedFields && lastResync.item.lockedFields.length > 0 &&
                ` · защищено полей: ${lastResync.item.lockedFields.length}`}
            </span>
          }
          description={lastResync.warning || lastResync.item.error}
        />
      )}

      <div className="tab-section-title">raw_json</div>
      {rawText ? (
        <pre className="json-view">{rawText}</pre>
      ) : (
        <Alert type="warning" showIcon message="У фильма нет raw_json." />
      )}

      <Typography.Paragraph type="secondary" style={{ marginTop: 14, marginBottom: 0, fontSize: 12 }}>
        Сырой JSON доступен клиентам отдельным публичным эндпоинтом{' '}
        <Typography.Text code>GET /api/v1/films/:id/raw</Typography.Text> (для заблокированного фильма
        возвращается 404).
      </Typography.Paragraph>
    </>
  );
};

