import {
  CloudDownloadOutlined,
  DeleteOutlined,
  ReloadOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Col,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Row,
  Select,
  Skeleton,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  type TableProps,
} from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import type {
  AllohaEnqueueResult,
  AllohaListType,
  AllohaPageJob,
  AllohaQueueList,
  AllohaQueueStatus,
  AllohaSettings,
  ImportResult,
} from '../api/types';
import { ImportResultView } from '../components/ImportResultView';
import { ErrorPanel, PageHead } from '../components/ui';
import { parseAllohaPages } from '../utils/alloha';
import { formatDateTime, formatNumber } from '../utils/format';
import { KINOPOISK_URL_EXAMPLE, parseKinopoiskId } from '../utils/kinopoisk';

interface SettingsFormValues {
  token: string;
  autoEnabled: boolean;
  autoList: AllohaListType;
  autoIntervalMinutes: number;
  autoPagesPerRun: number;
  autoDelayMs: number;
  autoMaxAttempts: number;
  autoNextPage: number;
}

const LIST_META: Record<AllohaListType, { label: string; color: string }> = {
  movie: { label: 'Фильмы', color: 'blue' },
  serial: { label: 'Сериалы', color: 'purple' },
};
const LIST_OPTIONS = (Object.keys(LIST_META) as AllohaListType[]).map((value) => ({
  value,
  label: `${LIST_META[value].label} (${value})`,
}));

const STATUS_META: Record<AllohaQueueStatus, { label: string; color: string }> = {
  pending: { label: 'Ожидает', color: 'gold' },
  processing: { label: 'Загружается', color: 'processing' },
  done: { label: 'Готово', color: 'green' },
  failed: { label: 'Ошибка', color: 'red' },
};
const STATUS_OPTIONS = (Object.keys(STATUS_META) as AllohaQueueStatus[]).map((value) => ({
  value,
  label: STATUS_META[value].label,
}));

export const AllohaPage = () => {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<SettingsFormValues>();

  const [manualInput, setManualInput] = useState('');
  const [manualResult, setManualResult] = useState<ImportResult | null>(null);
  const [pagesInput, setPagesInput] = useState('');
  const [pagesList, setPagesList] = useState<AllohaListType>('movie');
  const [refetchPages, setRefetchPages] = useState(false);
  const [queuePage, setQueuePage] = useState(1);
  const [queueLimit, setQueueLimit] = useState(10);
  const [queueStatus, setQueueStatus] = useState<AllohaQueueStatus | undefined>();
  const [queueList, setQueueList] = useState<AllohaListType | undefined>();
  const [settingsDirty, setSettingsDirty] = useState(false);

  /** ID из поля ручной загрузки: принимает число или ссылку на страницу Кинопоиска. */
  const manualParsed = useMemo(() => {
    if (!manualInput.trim()) return { id: null, error: null };
    try {
      return { id: parseKinopoiskId(manualInput), error: null };
    } catch (error) {
      return {
        id: null,
        error: errorMessage(error, 'Проверьте kinopoiskId или ссылку на Кинопоиск'),
      };
    }
  }, [manualInput]);
  const manualId = manualParsed.id;
  const manualError = manualParsed.error;

  const settingsQuery = useQuery<AllohaSettings>({
    queryKey: ['alloha-settings'],
    queryFn: () => api.get<AllohaSettings>('/admin/alloha/settings'),
    // Пока авто-режим включён, он может сам остановиться на конце списка — подхватываем это.
    refetchInterval: (query) => (query.state.data?.autoEnabled ? 10_000 : false),
  });
  const settings = settingsQuery.data;

  const queueQuery = useQuery<AllohaQueueList>({
    queryKey: ['alloha-queue', { queuePage, queueLimit, queueStatus, queueList }],
    queryFn: () =>
      api.get<AllohaQueueList>('/admin/alloha/queue', {
        params: {
          page: queuePage,
          limit: queueLimit,
          status: queueStatus,
          list: queueList,
        },
      }),
    refetchInterval: (query) => {
      const data = query.state.data;
      const active =
        (data?.counts.pending ?? 0) + (data?.counts.processing ?? 0) > 0;
      return active || settings?.autoEnabled ? 5000 : false;
    },
  });

  useEffect(() => {
    if (!settings || settingsDirty) return;
    form.setFieldsValue({
      token: settings.token,
      autoEnabled: settings.autoEnabled,
      autoList: settings.autoList,
      autoIntervalMinutes: settings.autoIntervalMinutes,
      autoPagesPerRun: settings.autoPagesPerRun,
      autoDelayMs: settings.autoDelayMs,
      autoMaxAttempts: settings.autoMaxAttempts,
      autoNextPage: settings.autoNextPage,
    });
  }, [settings, settingsDirty, form]);

  const refreshAllohaData = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['alloha-settings'] }),
      queryClient.invalidateQueries({ queryKey: ['alloha-queue'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-films'] }),
      queryClient.invalidateQueries({ queryKey: ['film'] }),
      queryClient.invalidateQueries({ queryKey: ['import-log'] }),
      queryClient.invalidateQueries({ queryKey: ['metrics-overview'] }),
    ]);
  };

  const settingsMutation = useMutation({
    mutationFn: (values: SettingsFormValues) =>
      api.patch<AllohaSettings>('/admin/alloha/settings', {
        token: values.token.trim(),
        autoEnabled: values.autoEnabled,
        autoList: values.autoList,
        autoIntervalMinutes: values.autoIntervalMinutes,
        autoPagesPerRun: values.autoPagesPerRun,
        autoDelayMs: values.autoDelayMs,
        autoMaxAttempts: values.autoMaxAttempts,
        autoNextPage: values.autoNextPage,
      }),
    onSuccess: async (data) => {
      message.success('Настройки Alloha сохранены');
      setSettingsDirty(false);
      form.setFieldsValue(data);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['alloha-settings'] }),
        queryClient.invalidateQueries({ queryKey: ['alloha-queue'] }),
      ]);
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось сохранить настройки Alloha')),
  });

  const manualMutation = useMutation({
    mutationFn: ({ id, dryRun }: { id: number; dryRun: boolean }) =>
      api.post<ImportResult>(
        `/admin/alloha/films/${id}/fetch${dryRun ? '?dryRun=true' : ''}`,
      ),
    onSuccess: async (data, variables) => {
      setManualResult(data);
      if (!variables.dryRun) {
        const item = data.items[0];
        if (data.summary.failed > 0) {
          message.warning(item?.error || 'Фильм не импортирован — подробности ниже');
        } else {
          message.success(
            item?.action === 'created'
              ? `Фильм создан: ${item.title || `KP ${variables.id}`}`
              : item?.action === 'updated'
                ? `Карточка обновлена: ${item.title || `KP ${variables.id}`}`
                : 'Данные уже актуальны — изменений нет',
          );
        }
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['admin-films'] }),
          queryClient.invalidateQueries({ queryKey: ['film'] }),
          queryClient.invalidateQueries({ queryKey: ['alloha-queue'] }),
          queryClient.invalidateQueries({ queryKey: ['alloha-settings'] }),
          queryClient.invalidateQueries({ queryKey: ['import-log'] }),
          queryClient.invalidateQueries({ queryKey: ['metrics-overview'] }),
        ]);
      }
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось получить фильм из Alloha')),
  });

  const enqueueMutation = useMutation({
    mutationFn: (payload: { list: AllohaListType; pages: number[]; refetch: boolean }) =>
      api.post<AllohaEnqueueResult>('/admin/alloha/queue', payload),
    onSuccess: async (data) => {
      message.success(
        `Страниц добавлено: ${data.enqueued}, пропущено: ${data.skipped} (запрошено ${data.requested})`,
      );
      setPagesInput('');
      setRefetchPages(false);
      setQueuePage(1);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['alloha-queue'] }),
        queryClient.invalidateQueries({ queryKey: ['alloha-settings'] }),
      ]);
      if (data.enqueued > 0) {
        message.info('Воркер обрабатывает страницы в фоне — статусы обновляются автоматически.');
      }
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось добавить страницы в очередь')),
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => api.post(`/admin/alloha/queue/${id}/retry`),
    onSuccess: async () => {
      message.success('Страница возвращена в очередь');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['alloha-queue'] }),
        queryClient.invalidateQueries({ queryKey: ['alloha-settings'] }),
      ]);
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось перезапустить страницу')),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/admin/alloha/queue/${id}`),
    onSuccess: async () => {
      message.success('Страница удалена из очереди');
      await queryClient.invalidateQueries({ queryKey: ['alloha-queue'] });
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось удалить страницу')),
  });

  const handleManual = (dryRun: boolean) => {
    if (!manualId) {
      message.warning(manualError || 'Укажите kinopoiskId или вставьте ссылку на страницу Кинопоиска');
      return;
    }
    manualMutation.mutate({ id: manualId, dryRun });
  };

  const handleEnqueue = () => {
    try {
      const pages = parseAllohaPages(pagesInput);
      enqueueMutation.mutate({ list: pagesList, pages, refetch: refetchPages });
    } catch (error) {
      message.error(errorMessage(error, 'Проверьте список страниц'));
    }
  };

  const counts = queueQuery.data?.counts ?? { pending: 0, processing: 0, done: 0, failed: 0 };
  const manualItem = manualResult?.items[0];

  const queueColumns: TableProps<AllohaPageJob>['columns'] = [
    {
      title: 'Список',
      dataIndex: 'listType',
      key: 'listType',
      width: 140,
      render: (value: AllohaListType, record) => (
        <Space size={4} wrap>
          <Tag color={LIST_META[value]?.color}>{LIST_META[value]?.label ?? value}</Tag>
          {record.autoGenerated && <Tag>авто</Tag>}
        </Space>
      ),
    },
    {
      title: 'Страница',
      dataIndex: 'page',
      key: 'page',
      width: 95,
      render: (value: number) => <span className="mono">{value}</span>,
    },
    {
      title: 'Статус',
      dataIndex: 'status',
      key: 'status',
      width: 190,
      render: (value: AllohaQueueStatus, record) => (
        <Space size={4} wrap>
          <Tag color={STATUS_META[value].color}>{STATUS_META[value].label}</Tag>
          {record.endOfList && <Tag>конец списка</Tag>}
        </Space>
      ),
    },
    {
      title: 'Попыток',
      dataIndex: 'attempts',
      key: 'attempts',
      width: 85,
      render: (value: number) => <span className="mono">{value}</span>,
    },
    {
      title: 'Фильмов',
      key: 'fetched',
      width: 90,
      render: (_, record) => <span className="mono">{record.counts.fetched}</span>,
    },
    {
      title: 'Итог',
      key: 'summary',
      width: 270,
      render: (_, record) =>
        record.status === 'pending' || record.status === 'processing' ? (
          <span className="faint">—</span>
        ) : (
          <div style={{ fontSize: 12, lineHeight: 1.5 }}>
            <div>
              создано {record.counts.created} · обновлено {record.counts.updated} · без изм.{' '}
              {record.counts.unchanged}
            </div>
            <div>
              ошибок {record.counts.failed} · пропущено {record.counts.skipped}
            </div>
          </div>
        ),
    },
    {
      title: 'Следующая',
      dataIndex: 'nextPage',
      key: 'nextPage',
      width: 100,
      render: (value: number | null) =>
        value === null ? <span className="faint">—</span> : <span className="mono">{value}</span>,
    },
    {
      title: 'Ошибка',
      dataIndex: 'lastError',
      key: 'lastError',
      width: 240,
      render: (value: string | null) =>
        value ? (
          <Tooltip title={value}>
            <span className="danger-text cell-ellipsis" style={{ display: 'block', maxWidth: 230 }}>
              {value}
            </span>
          </Tooltip>
        ) : (
          <span className="faint">—</span>
        ),
    },
    {
      title: 'Обновлена',
      key: 'finishedAt',
      width: 165,
      render: (_, record) => (
        <span className="muted">{formatDateTime(record.finishedAt ?? record.createdAt)}</span>
      ),
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 115,
      fixed: 'right',
      render: (_, record) => (
        <Space size={4}>
          {record.status === 'failed' && (
            <Tooltip title="Вернуть в очередь и сбросить попытки">
              <Button
                size="small"
                icon={<SyncOutlined />}
                loading={retryMutation.isPending && retryMutation.variables === record.id}
                onClick={() => retryMutation.mutate(record.id)}
                aria-label="Повторить загрузку страницы"
              />
            </Tooltip>
          )}
          <Popconfirm
            title="Удалить страницу из очереди?"
            okText="Удалить"
            cancelText="Отмена"
            okButtonProps={{ danger: true }}
            disabled={record.status === 'processing'}
            onConfirm={() => removeMutation.mutate(record.id)}
          >
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              disabled={record.status === 'processing'}
              loading={removeMutation.isPending && removeMutation.variables === record.id}
              aria-label="Удалить страницу из очереди"
            />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      <PageHead
        kicker="Источник"
        title="Alloha"
        description="Второй источник данных: ручная загрузка фильма по kinopoiskId или ссылке, постраничная очередь и автоматический обход каталога. Ответ Alloha приводится к формату Кинопоиска и импортируется общим FilmImportService."
        actions={
          <Button
            icon={<ReloadOutlined />}
            loading={settingsQuery.isFetching || queueQuery.isFetching}
            onClick={() => void refreshAllohaData()}
          >
            Обновить
          </Button>
        }
      />

      {settingsQuery.isError && (
        <ErrorPanel error={settingsQuery.error} onRetry={() => void settingsQuery.refetch()} />
      )}

      {settingsQuery.isLoading && !settings ? (
        <Card className="section-card">
          <Skeleton active paragraph={{ rows: 10 }} />
        </Card>
      ) : settings ? (
        <>
          {!settings.tokenConfigured && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message="Токен Alloha не задан"
              description="Укажите токен в настройках ниже — без него ручная и автоматическая загрузка недоступны. Токен хранится в БД и используется только для запросов к api.alloha.tv."
            />
          )}

          <div className="dash-grid" style={{ marginBottom: 16 }}>
            <Card
              className="section-card"
              title={
                <Space>
                  <CloudDownloadOutlined />
                  Ручная загрузка из Alloha
                </Space>
              }
            >
              <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
                Запрос идёт на <span className="mono">/?token=…&amp;kp=&#123;kinopoiskId&#125;</span>.
                Ответ приводится к эталонному JSON Кинопоиска (лишние поля Alloha отбрасываются) и
                импортируется с учётом fieldOverrides и source=manual. Preview показывает diff и
                ничего не сохраняет. Вместо ID можно вставить ссылку вида{' '}
                <span className="mono">{KINOPOISK_URL_EXAMPLE}</span>.
              </Typography.Paragraph>
              <Space wrap>
                <Input
                  allowClear
                  placeholder="ID или ссылка на Кинопоиск"
                  value={manualInput}
                  status={manualError ? 'error' : undefined}
                  aria-label="Kinopoisk ID или ссылка на страницу фильма"
                  onChange={(event) => {
                    setManualInput(event.target.value);
                    setManualResult(null);
                  }}
                  onPressEnter={() => handleManual(true)}
                  style={{ width: 380, maxWidth: '100%' }}
                />
                <Button
                  icon={<CloudDownloadOutlined />}
                  loading={manualMutation.isPending && manualMutation.variables?.dryRun === true}
                  disabled={!manualId || manualMutation.isPending}
                  onClick={() => handleManual(true)}
                >
                  Preview diff
                </Button>
                <Button
                  type="primary"
                  icon={<CloudDownloadOutlined />}
                  loading={manualMutation.isPending && manualMutation.variables?.dryRun === false}
                  disabled={!manualId || manualMutation.isPending}
                  onClick={() => handleManual(false)}
                >
                  Получить и импортировать
                </Button>
              </Space>
              {manualError ? (
                <Typography.Text type="danger" style={{ display: 'block', marginTop: 8, fontSize: 12 }}>
                  {manualError}
                </Typography.Text>
              ) : manualId ? (
                <Typography.Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 12 }}>
                  Kinopoisk ID: <span className="mono">{manualId}</span>
                </Typography.Text>
              ) : null}

              {manualResult && (
                <div style={{ marginTop: 18 }}>
                  <Alert
                    type={
                      manualResult.dryRun
                        ? 'info'
                        : manualResult.summary.failed > 0
                          ? 'warning'
                          : 'success'
                    }
                    showIcon
                    message={
                      manualResult.dryRun
                        ? 'Preview: фильм ещё не сохранён'
                        : manualResult.summary.failed > 0
                          ? 'Импорт не выполнен — смотрите ошибку ниже'
                          : 'Импорт выполнен'
                    }
                    style={{ marginBottom: 12 }}
                  />
                  <ImportResultView result={manualResult} />
                  {!manualResult.dryRun && manualItem?.filmId && (
                    <Space wrap style={{ marginTop: 10 }}>
                      <Button type="primary" onClick={() => navigate(`/films/${manualItem.filmId}`)}>
                        Открыть карточку фильма
                      </Button>
                      <Button
                        onClick={() => {
                          setManualInput('');
                          setManualResult(null);
                        }}
                      >
                        Загрузить другой фильм
                      </Button>
                    </Space>
                  )}
                </div>
              )}
            </Card>

            <div style={{ display: 'grid', gap: 16 }}>
              <Card className="section-card" title="Очередь страниц">
                <div
                  className="meta-grid"
                  style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', marginBottom: 0 }}
                >
                  <div className="meta-tile">
                    <div className="meta-tile-label">Ожидают</div>
                    <div className="meta-tile-value">{formatNumber(counts.pending)}</div>
                  </div>
                  <div className="meta-tile">
                    <div className="meta-tile-label">Загружаются</div>
                    <div className="meta-tile-value">{formatNumber(counts.processing)}</div>
                  </div>
                  <div className="meta-tile">
                    <div className="meta-tile-label">Готово</div>
                    <div className="meta-tile-value" style={{ color: '#6bf0b7' }}>
                      {formatNumber(counts.done)}
                    </div>
                  </div>
                  <div className="meta-tile">
                    <div className="meta-tile-label">С ошибкой</div>
                    <div
                      className="meta-tile-value"
                      style={{ color: counts.failed > 0 ? '#ff8b83' : undefined }}
                    >
                      {formatNumber(counts.failed)}
                    </div>
                  </div>
                </div>
              </Card>
              <Card className="section-card" title="Авто-режим">
                <Space wrap style={{ marginBottom: 10 }}>
                  {settings.autoEnabled ? <Tag color="green">Включён</Tag> : <Tag>Выключен</Tag>}
                  <span className="muted">
                    список: {LIST_META[settings.autoList].label} · каждые {settings.autoIntervalMinutes} мин ·
                    до {settings.autoPagesPerRun} стр. · пауза {formatNumber(settings.autoDelayMs)} мс
                  </span>
                </Space>
                {settings.autoStoppedReason && (
                  <Alert
                    type="warning"
                    showIcon
                    style={{ marginBottom: 10 }}
                    message="Авто-режим остановлен"
                    description={settings.autoStoppedReason}
                  />
                )}
                <div className="field-hint">
                  {settings.lastAutoRunAt
                    ? `Последний запуск: ${formatDateTime(settings.lastAutoRunAt)}`
                    : 'Авто-режим ещё не запускался.'}{' '}
                  Следующая страница для планирования: <span className="mono">{settings.autoNextPage}</span>.
                  Очередь обрабатывается фоновым воркером независимо от авто-режима.
                </div>
              </Card>
            </div>
          </div>

          <Form<SettingsFormValues>
            form={form}
            layout="vertical"
            requiredMark={false}
            onValuesChange={(changed: Partial<SettingsFormValues>) => {
              setSettingsDirty(true);
              // Смена списка (movie ↔ serial) обнуляет курсор авто-режима.
              if (changed.autoList !== undefined) form.setFieldValue('autoNextPage', 1);
            }}
            onFinish={(values) => settingsMutation.mutate(values)}
          >
            <Card
              className="section-card"
              title="API-токен Alloha"
              style={{ marginBottom: 16 }}
            >
              <Form.Item
                label="Токен API"
                name="token"
                rules={[{ max: 255, message: 'Токен длиннее 255 символов' }]}
                extra="Токен хранится в БД (alloha_settings) и не пишется в аудит и логи. Пустое поле очищает сохранённый токен."
              >
                <Input.Password
                  placeholder="Вставьте токен из личного кабинета Alloha"
                  autoComplete="off"
                  maxLength={255}
                  style={{ maxWidth: 560 }}
                />
              </Form.Item>
              <div className="field-hint">
                Запросы: <span className="mono">?token=…&amp;kp=&#123;id&#125;</span> для фильма и{' '}
                <span className="mono">?token=…&amp;order=date&amp;list=movie&amp;page=&#123;n&#125;</span> для
                списка. Одна страница списка содержит до 30 фильмов и обрабатывается одним запросом.
              </div>
            </Card>

            <Card
              className="section-card"
              title="Автоматический парсинг страниц"
              style={{ marginBottom: 16 }}
            >
              <Row gutter={[16, 0]}>
                <Col xs={24} md={8}>
                  <Form.Item
                    label="Авто-режим"
                    name="autoEnabled"
                    valuePropName="checked"
                    extra="Сам ставит в очередь следующие страницы выбранного списка и останавливается на конце каталога."
                  >
                    <Switch />
                  </Form.Item>
                </Col>
                <Col xs={12} md={4}>
                  <Form.Item label="Список" name="autoList">
                    <Select<AllohaListType> options={LIST_OPTIONS} />
                  </Form.Item>
                </Col>
                <Col xs={12} md={4}>
                  <Form.Item label="Интервал, мин" name="autoIntervalMinutes">
                    <InputNumber min={1} max={1440} precision={0} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={12} md={4}>
                  <Form.Item label="Страниц за запуск" name="autoPagesPerRun">
                    <InputNumber min={1} max={50} precision={0} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={12} md={4}>
                  <Form.Item label="Пауза, мс" name="autoDelayMs">
                    <InputNumber min={0} max={60000} step={100} precision={0} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={12} md={4}>
                  <Form.Item label="Попыток при ошибке" name="autoMaxAttempts">
                    <InputNumber min={1} max={10} precision={0} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={12} md={4}>
                  <Form.Item
                    label="Следующая страница"
                    name="autoNextPage"
                    extra="Курсор авто-режима"
                  >
                    <InputNumber min={1} max={1_000_000} precision={0} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
              </Row>
              <div className="field-hint">
                Авто-режим раз в интервал ставит в очередь следующие страницы выбранного списка:
                «Страниц за запуск» задаёт размер этой порции. Воркер обрабатывает все готовые страницы
                подряд с паузой «Пауза, мс» — ручная очередь не ждёт следующего интервала. При достижении
                конца списка (next_page = null) авто-режим останавливается и сбрасывает курсор на
                страницу 1; чтобы пройти каталог повторно, включите авто-режим снова. При смене списка
                курсор автоматически сбрасывается на 1.
              </div>
            </Card>

            <div className="editor-footer" style={{ marginBottom: 18 }}>
              <Button type="primary" htmlType="submit" loading={settingsMutation.isPending}>
                Сохранить настройки
              </Button>
              <span className="field-hint">
                Сохранение будит воркер: страницы из очереди начнут обрабатываться сразу.
              </span>
            </div>
          </Form>

          <Card
            className="section-card"
            title="Очередь страниц Alloha"
            extra={
              <Space wrap>
                <Select<AllohaListType>
                  allowClear
                  placeholder="Все списки"
                  options={LIST_OPTIONS}
                  value={queueList}
                  style={{ width: 160 }}
                  onChange={(value) => {
                    setQueueList(value);
                    setQueuePage(1);
                  }}
                />
                <Select<AllohaQueueStatus>
                  allowClear
                  placeholder="Все статусы"
                  options={STATUS_OPTIONS}
                  value={queueStatus}
                  style={{ width: 170 }}
                  onChange={(value) => {
                    setQueueStatus(value);
                    setQueuePage(1);
                  }}
                />
              </Space>
            }
          >
            <div className="filter-bar" style={{ marginBottom: 14 }}>
              <Input.TextArea
                rows={2}
                placeholder="Страницы: 1, 2, 5-10 (через запятую, пробел или перенос строки)"
                value={pagesInput}
                onChange={(event) => setPagesInput(event.target.value)}
                style={{ flex: '1 1 360px', minWidth: 260 }}
              />
              <Space wrap>
                <Select<AllohaListType>
                  options={LIST_OPTIONS}
                  value={pagesList}
                  style={{ width: 170 }}
                  onChange={(value) => setPagesList(value)}
                />
                <Checkbox
                  checked={refetchPages}
                  onChange={(event) => setRefetchPages(event.target.checked)}
                >
                  Перезапросить уже обработанные
                </Checkbox>
                <Button
                  type="primary"
                  icon={<CloudDownloadOutlined />}
                  loading={enqueueMutation.isPending}
                  disabled={!pagesInput.trim()}
                  onClick={handleEnqueue}
                >
                  Добавить страницы в очередь
                </Button>
              </Space>
            </div>

            {queueQuery.isError && (
              <ErrorPanel error={queueQuery.error} onRetry={() => void queueQuery.refetch()} />
            )}
            <Table<AllohaPageJob>
              className="card-table"
              rowKey="id"
              columns={queueColumns}
              dataSource={queueQuery.data?.items ?? []}
              loading={queueQuery.isLoading}
              scroll={{ x: 1500 }}
              pagination={{
                current: queuePage,
                pageSize: queueLimit,
                total: queueQuery.data?.total ?? 0,
                showSizeChanger: true,
                pageSizeOptions: [10, 20, 50],
                showTotal: (total) => `Задач в очереди: ${total}`,
                onChange: (nextPage, nextLimit) => {
                  setQueuePage(nextPage);
                  setQueueLimit(nextLimit);
                },
              }}
            />
            <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0, fontSize: 12 }}>
              Очередь хранится в PostgreSQL и переживает перезапуск: задачи, прерванные рестартом,
              возвращаются в PENDING. Один запрос к списку Alloha приносит до 30 фильмов; элементы без
              kinopoiskId (id_kp = null) пропускаются. Повторное добавление уже существующей страницы
              без «Перезапросить…» пропускается. Авто-режим ставит в очередь следующие страницы сам,
              пока не достигнет конца списка.
            </Typography.Paragraph>
          </Card>
        </>
      ) : null}
    </>
  );
};
