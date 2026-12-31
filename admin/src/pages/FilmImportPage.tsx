import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  FileTextOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Input,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  Upload,
  type TableProps,
  type UploadProps,
} from 'antd';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import type {
  ImportAction,
  ImportLogEntry,
  ImportResult,
  Paginated,
} from '../api/types';
import { ImportResultView } from '../components/ImportResultView';
import { ErrorPanel, PageHead } from '../components/ui';
import {
  formatBytes,
  formatDateTime,
  formatJsonPreview,
  importActionColor,
  importActionLabel,
} from '../utils/format';

type InputMode = 'paste' | 'file';

const LOG_ACTION_OPTIONS = Object.entries(importActionLabel).map(([value, label]) => ({
  value: value as ImportAction,
  label,
}));

export const FilmImportPage = () => {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<InputMode>('paste');
  const [jsonText, setJsonText] = useState('');
  const [sourceVersion, setSourceVersion] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileBytes, setFileBytes] = useState(0);
  const [parseError, setParseError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  const [logPage, setLogPage] = useState(1);
  const [logLimit, setLogLimit] = useState(10);
  const [logAction, setLogAction] = useState<ImportAction | undefined>();

  const importUrl = useMemo(() => {
    const version = sourceVersion.trim();
    return version
      ? `/admin/films/import?sourceVersion=${encodeURIComponent(version)}`
      : '/admin/films/import';
  }, [sourceVersion]);

  const parseInput = (): unknown | null => {
    if (!jsonText.trim()) {
      setParseError('Вставьте JSON или загрузите файл.');
      return null;
    }
    try {
      const parsed: unknown = JSON.parse(jsonText);
      setParseError(null);
      return parsed;
    } catch (error) {
      setParseError(
        `JSON не разобран: ${error instanceof Error ? error.message : 'проверьте синтаксис'}`,
      );
      return null;
    }
  };

  const resetOutput = () => {
    setPreview(null);
    setResult(null);
    setParseError(null);
  };

  const previewMutation = useMutation({
    mutationFn: (payload: unknown) =>
      api.post<ImportResult>(`${importUrl}${importUrl.includes('?') ? '&' : '?'}dryRun=true`, payload),
    onSuccess: (data) => {
      setPreview(data);
      setResult(null);
      if (data.summary.failed > 0) {
        message.warning(`Preview: ${data.summary.failed} строк(и) с ошибками — проверьте diff перед импортом.`);
      }
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось построить preview')),
  });

  const importMutation = useMutation({
    mutationFn: (payload: unknown) => api.post<ImportResult>(importUrl, payload),
    onSuccess: (data) => {
      setResult(data);
      setPreview(null);
      setLogPage(1);
      void queryClient.invalidateQueries({ queryKey: ['import-log'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-films'] });
      void queryClient.invalidateQueries({ queryKey: ['metrics-overview'] });
      if (data.summary.failed > 0) {
        message.warning(
          `Импорт завершён: ${data.summary.created + data.summary.updated + data.summary.unchanged} строк обработано, ${data.summary.failed} с ошибками.`,
        );
      } else {
        message.success(
          `Импорт завершён: создано ${data.summary.created}, обновлено ${data.summary.updated}, без изменений ${data.summary.unchanged}.`,
        );
      }
    },
    onError: (error) => message.error(errorMessage(error, 'Импорт не выполнен')),
  });

  const logQuery = useQuery<Paginated<ImportLogEntry>>({
    queryKey: ['import-log', { logPage, logLimit, logAction }],
    queryFn: () =>
      api.get<Paginated<ImportLogEntry>>('/admin/films/import-log', {
        params: { page: logPage, limit: logLimit, action: logAction },
      }),
  });

  const readFile = async (file: File): Promise<void> => {
    try {
      const text = await file.text();
      setJsonText(text);
      setFileName(file.name);
      setFileBytes(file.size);
      resetOutput();
      message.success(`Файл «${file.name}» загружен в редактор`);
    } catch (error) {
      message.error(errorMessage(error, 'Не удалось прочитать файл'));
    }
  };

  const beforeUpload: UploadProps['beforeUpload'] = (file) => {
    void readFile(file as unknown as File);
    return false;
  };

  const handlePreview = () => {
    const payload = parseInput();
    if (payload !== null) previewMutation.mutate(payload);
  };

  const handleImport = () => {
    if (!preview) return;
    const payload = parseInput();
    if (payload !== null) {
      importMutation.mutate(payload);
    }
  };

  const logColumns: TableProps<ImportLogEntry>['columns'] = [
    {
      title: 'Время',
      dataIndex: 'importedAt',
      key: 'importedAt',
      width: 165,
      render: (value: string) => <span className="muted">{formatDateTime(value)}</span>,
    },
    {
      title: 'Результат',
      dataIndex: 'action',
      key: 'action',
      width: 145,
      render: (value: ImportAction) => (
        <Tag color={importActionColor[value]}>{importActionLabel[value]}</Tag>
      ),
    },
    {
      title: 'Kinopoisk ID',
      dataIndex: 'kinopoiskId',
      key: 'kinopoiskId',
      width: 120,
      render: (value: number | string | null) =>
        value === null ? <span className="faint">—</span> : <span className="mono">{value}</span>,
    },
    {
      title: 'Фильм / ошибка',
      key: 'film',
      width: 320,
      render: (_, record) => (
        <div style={{ minWidth: 0 }}>
          {record.film ? (
            <div className="cell-title cell-ellipsis">
              {record.film.nameRu || record.film.nameEn || `KP ${record.film.kinopoiskId}`}
            </div>
          ) : (
            <div className="cell-sub cell-ellipsis">Строка #{record.rowIndex !== null ? record.rowIndex + 1 : '—'}</div>
          )}
          {record.error && <div className="cell-sub danger-text cell-ellipsis">{record.error}</div>}
        </div>
      ),
    },
    {
      title: 'Версия источника',
      dataIndex: 'sourceVersion',
      key: 'sourceVersion',
      width: 190,
      render: (value: string | null) => <span className="muted mono" style={{ fontSize: 11.5 }}>{value || '—'}</span>,
    },
    {
      title: 'Кто импортировал',
      key: 'importer',
      width: 200,
      render: (_, record) =>
        record.importer ? (
          <span className="muted">{record.importer.email}</span>
        ) : (
          <span className="faint">—</span>
        ),
    },
  ];

  return (
    <>
      <PageHead
        kicker="Импорт"
        title="Импорт фильмов"
        description="Вставьте JSON Кинопоиска или загрузите файл. Сначала выполняется dry-run и показывается diff; запись в БД происходит только после подтверждения. Ошибки по строкам не прерывают обработку остальных."
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/films')}>
              К фильмам
            </Button>
            <Button
              icon={<ReloadOutlined />}
              loading={logQuery.isFetching}
              onClick={() => void logQuery.refetch()}
            >
              Обновить лог
            </Button>
          </>
        }
      />

      <Card className="section-card" style={{ marginBottom: 18 }}>
        <Space wrap style={{ marginBottom: 14 }}>
          <Segmented<InputMode>
            value={mode}
            onChange={(value) => setMode(value)}
            options={[
              { value: 'paste', label: 'Вставить JSON', icon: <FileTextOutlined /> },
              { value: 'file', label: 'Загрузить файл', icon: <UploadOutlined /> },
            ]}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="muted mono" style={{ fontSize: 12 }}>
              sourceVersion
            </span>
            <Input
              allowClear
              placeholder="kinopoiskapiunofficial.tech/v2.2"
              value={sourceVersion}
              onChange={(event) => {
                setSourceVersion(event.target.value);
              }}
              style={{ width: 330 }}
            />
          </div>
        </Space>

        {mode === 'file' && (
          <div style={{ marginBottom: 14 }}>
            <Upload.Dragger
              accept=".json,application/json"
              showUploadList={false}
              beforeUpload={beforeUpload}
              multiple={false}
            >
              <p className="ant-upload-drag-icon">
                <UploadOutlined />
              </p>
              <p className="ant-upload-text">Перетащите JSON-файл сюда или нажмите для выбора</p>
              <p className="ant-upload-hint">
                Один объект фильма или массив объектов Кинопоиска. Файл читается в браузере и не загружается на сервер до preview.
              </p>
            </Upload.Dragger>
            {fileName && (
              <Alert
                type="success"
                showIcon
                style={{ marginTop: 12 }}
                message={
                  <span>
                    Загружен файл <strong>{fileName}</strong> · {formatBytes(fileBytes)} — содержимое
                    перенесено в редактор ниже.
                  </span>
                }
              />
            )}
          </div>
        )}

        <div className="tab-section-title">JSON для импорта</div>
        <Input.TextArea
          className="json-editor"
          rows={16}
          spellCheck={false}
          value={jsonText}
          placeholder={'{\n  "kinopoiskId": 301,\n  "nameRu": "Матрица",\n  ...\n}\n\nили массив [ {...}, {...} ]'}
          onChange={(event) => {
            setJsonText(event.target.value);
            resetOutput();
          }}
        />
        {parseError && <Alert type="error" showIcon message={parseError} style={{ marginTop: 12 }} />}

        <div className="editor-footer">
          <Button
            type="primary"
            icon={<PlayCircleOutlined />}
            loading={previewMutation.isPending}
            disabled={!jsonText.trim()}
            onClick={handlePreview}
          >
            Preview diff (dry run)
          </Button>
          <span className="faint" style={{ fontSize: 12 }}>
            Preview ничего не записывает в БД и не создаёт записей в film_import_log.
          </span>
        </div>
      </Card>

      {preview && (
        <Card
          className="section-card"
          style={{ marginBottom: 18 }}
          title="Preview diff — проверьте изменения"
          extra={
            <Button
              type="primary"
              icon={<CheckCircleOutlined />}
              loading={importMutation.isPending}
              disabled={preview.summary.total === 0 || preview.summary.failed === preview.summary.total}
              onClick={handleImport}
            >
              Подтвердить импорт
            </Button>
          }
        >
          {preview.summary.failed > 0 && preview.summary.failed < preview.summary.total && (
            <Alert
              type="warning"
              showIcon
              message="Часть строк содержит ошибки и не будет импортирована. Валидные строки можно подтвердить."
              style={{ marginBottom: 12 }}
            />
          )}
          <ImportResultView result={preview} />
        </Card>
      )}

      {result && (
        <Card className="section-card" style={{ marginBottom: 18 }} title="Результат импорта">
          <Alert
            type={result.summary.failed > 0 ? 'warning' : 'success'}
            showIcon
            message={
              result.summary.failed > 0
                ? 'Импорт выполнен частично — проверьте строки с ошибками в логе ниже.'
                : 'Импорт выполнен успешно.'
            }
            style={{ marginBottom: 14 }}
          />
          <ImportResultView result={result} />
        </Card>
      )}

      <Card
        className="section-card"
        title="Журнал импорта"
        extra={
          <Space wrap>
            <Select<ImportAction>
              allowClear
              placeholder="Все результаты"
              options={LOG_ACTION_OPTIONS}
              value={logAction}
              style={{ width: 190 }}
              onChange={(value) => {
                setLogAction(value);
                setLogPage(1);
              }}
            />
          </Space>
        }
      >
        {logQuery.isError && (
          <ErrorPanel error={logQuery.error} onRetry={() => void logQuery.refetch()} />
        )}
        <Table<ImportLogEntry>
          className="card-table"
          rowKey="id"
          columns={logColumns}
          dataSource={logQuery.data?.items ?? []}
          loading={logQuery.isLoading}
          scroll={{ x: 1050 }}
          pagination={{
            current: logPage,
            pageSize: logLimit,
            total: logQuery.data?.total ?? 0,
            showSizeChanger: true,
            pageSizeOptions: [10, 20, 50],
            showTotal: (total) => `Записей в журнале: ${total}`,
            onChange: (nextPage, nextLimit) => {
              setLogPage(nextPage);
              setLogLimit(nextLimit);
            },
          }}
          expandable={{
            rowExpandable: (record) => record.payload !== null && record.payload !== undefined,
            expandedRowRender: (record) => (
              <pre className="json-view" style={{ maxHeight: 280 }}>
                {JSON.stringify(record.payload, null, 2)}
              </pre>
            ),
          }}
        />
        <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0, fontSize: 12 }}>
          В журнал попадают payload каждой строки, ошибки и версия источника. При ошибке строка
          сохраняется с kinopoiskId = null, если его не удалось извлечь из JSON.
          Пример payload: {formatJsonPreview({ kinopoiskId: 301, nameRu: 'Матрица' })}
        </Typography.Paragraph>
      </Card>
    </>
  );
};
