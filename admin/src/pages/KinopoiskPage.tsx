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
  ImportResult,
  KinopoiskEnqueueResult,
  KinopoiskQueueItem,
  KinopoiskQueueList,
  KinopoiskQueueStatus,
  KinopoiskSettings,
} from '../api/types';
import { ImportResultView } from '../components/ImportResultView';
import { ErrorPanel, PageHead } from '../components/ui';
import { formatDateTime, formatNumber } from '../utils/format';
import {
  KINOPOISK_URL_EXAMPLE,
  parseKinopoiskId,
  parseKinopoiskIds,
} from '../utils/kinopoisk';

interface SettingsFormValues {
  autoEnabled: boolean;
  autoIntervalMinutes: number;
  autoBatchSize: number;
  autoDelayMs: number;
  autoMaxAttempts: number;
  imageProxyEnabled: boolean;
  imageProxyBaseUrl: string;
}

const STATUS_META: Record<KinopoiskQueueStatus, { label: string; color: string }> = {
  pending: { label: 'Ожидает', color: 'gold' },
  processing: { label: 'Загружается', color: 'processing' },
  done: { label: 'Готово', color: 'green' },
  failed: { label: 'Ошибка', color: 'red' },
};

const STATUS_OPTIONS = (Object.keys(STATUS_META) as KinopoiskQueueStatus[]).map((value) => ({
  value,
  label: STATUS_META[value].label,
}));

export const KinopoiskPage = () => {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<SettingsFormValues>();

  const [manualInput, setManualInput] = useState('');
  const [manualResult, setManualResult] = useState<ImportResult | null>(null);
  const [queueInput, setQueueInput] = useState('');
  const [refetchDone, setRefetchDone] = useState(false);
  const [queuePage, setQueuePage] = useState(1);
  const [queueLimit, setQueueLimit] = useState(10);
  const [queueStatus, setQueueStatus] = useState<KinopoiskQueueStatus | undefined>();
  const watchedProxyBase = Form.useWatch('imageProxyBaseUrl', form);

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

  const settingsQuery = useQuery<KinopoiskSettings>({
    queryKey: ['kinopoisk-settings'],
    queryFn: () => api.get<KinopoiskSettings>('/admin/kinopoisk/settings'),
  });
  const settings = settingsQuery.data;

  const queueQuery = useQuery<KinopoiskQueueList>({
    queryKey: ['kinopoisk-queue', { page: queuePage, limit: queueLimit, status: queueStatus }],
    queryFn: () =>
      api.get<KinopoiskQueueList>('/admin/kinopoisk/queue', {
        params: { page: queuePage, limit: queueLimit, status: queueStatus },
      }),
    refetchInterval: settings?.autoEnabled ? 7000 : false,
  });

  useEffect(() => {
    if (!settings) return;
    form.setFieldsValue({
      autoEnabled: settings.autoEnabled,
      autoIntervalMinutes: settings.autoIntervalMinutes,
      autoBatchSize: settings.autoBatchSize,
      autoDelayMs: settings.autoDelayMs,
      autoMaxAttempts: settings.autoMaxAttempts,
      imageProxyEnabled: settings.imageProxyEnabled,
      imageProxyBaseUrl: settings.imageProxyBaseUrl,
    });
  }, [settings, form]);

  const refreshKinopoiskData = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['kinopoisk-settings'] }),
      queryClient.invalidateQueries({ queryKey: ['kinopoisk-queue'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-films'] }),
      queryClient.invalidateQueries({ queryKey: ['film'] }),
      queryClient.invalidateQueries({ queryKey: ['metrics-overview'] }),
    ]);
  };

  const settingsMutation = useMutation({
    mutationFn: (values: SettingsFormValues) =>
      api.patch<KinopoiskSettings>('/admin/kinopoisk/settings', {
        autoEnabled: values.autoEnabled,
        autoIntervalMinutes: values.autoIntervalMinutes,
        autoBatchSize: values.autoBatchSize,
        autoDelayMs: values.autoDelayMs,
        autoMaxAttempts: values.autoMaxAttempts,
        imageProxyEnabled: values.imageProxyEnabled,
        imageProxyBaseUrl: values.imageProxyBaseUrl.trim(),
      }),
    onSuccess: async (data) => {
      message.success('Настройки Kinopoisk сохранены');
      form.setFieldsValue(data);
      await refreshKinopoiskData();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось сохранить настройки Kinopoisk')),
  });

  const manualMutation = useMutation({
    mutationFn: ({ id, dryRun }: { id: number; dryRun: boolean }) =>
      api.post<ImportResult>(
        `/admin/kinopoisk/films/${id}/fetch${dryRun ? '?dryRun=true' : ''}`,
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
          queryClient.invalidateQueries({ queryKey: ['kinopoisk-queue'] }),
          queryClient.invalidateQueries({ queryKey: ['import-log'] }),
          queryClient.invalidateQueries({ queryKey: ['metrics-overview'] }),
        ]);
      }
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось получить фильм из Kinopoisk')),
  });

  const enqueueMutation = useMutation({
    mutationFn: (payload: { kinopoiskIds: number[]; refetch: boolean }) =>
      api.post<KinopoiskEnqueueResult>('/admin/kinopoisk/queue', payload),
    onSuccess: async (data) => {
      message.success(
        `В очередь добавлено: ${data.enqueued}, пропущено: ${data.skipped} (запрошено ${data.requested})`,
      );
      setQueueInput('');
      setRefetchDone(false);
      setQueuePage(1);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['kinopoisk-queue'] }),
        queryClient.invalidateQueries({ queryKey: ['kinopoisk-settings'] }),
      ]);
      if (data.enqueued > 0 && !settings?.autoEnabled) {
        message.info('Авто-режим выключен: задачи будут ждать. Включите его в настройках или загружайте фильмы вручную.');
      }
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось добавить kinopoiskId в очередь')),
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => api.post(`/admin/kinopoisk/queue/${id}/retry`),
    onSuccess: async () => {
      message.success('Задача возвращена в очередь');
      await queryClient.invalidateQueries({ queryKey: ['kinopoisk-queue'] });
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось перезапустить задачу')),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/admin/kinopoisk/queue/${id}`),
    onSuccess: async () => {
      message.success('Задача удалена из очереди');
      await queryClient.invalidateQueries({ queryKey: ['kinopoisk-queue'] });
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось удалить задачу')),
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
      const kinopoiskIds = parseKinopoiskIds(queueInput);
      enqueueMutation.mutate({ kinopoiskIds, refetch: refetchDone });
    } catch (error) {
      message.error(errorMessage(error, 'Проверьте список kinopoiskId или ссылок на Кинопоиск'));
    }
  };

  const counts = queueQuery.data?.counts ?? { pending: 0, processing: 0, done: 0, failed: 0 };
  const proxyBase = (watchedProxyBase || settings?.imageProxyBaseUrl || '').trim().replace(/\/+$/, '');
  const manualItem = manualResult?.items[0];

  const queueColumns: TableProps<KinopoiskQueueItem>['columns'] = [
    {
      title: 'kinopoiskId',
      dataIndex: 'kinopoiskId',
      key: 'kinopoiskId',
      width: 115,
      render: (value: number | string) => <span className="mono">{value}</span>,
    },
    {
      title: 'Статус',
      dataIndex: 'status',
      key: 'status',
      width: 135,
      render: (value: KinopoiskQueueStatus) => (
        <Tag color={STATUS_META[value].color}>{STATUS_META[value].label}</Tag>
      ),
    },
    {
      title: 'Попыток',
      dataIndex: 'attempts',
      key: 'attempts',
      width: 90,
      render: (value: number) => <span className="mono">{value}</span>,
    },
    {
      title: 'Фильм',
      key: 'film',
      width: 250,
      render: (_, record) =>
        record.film ? (
          <Button
            type="link"
            size="small"
            style={{ paddingInline: 0, height: 'auto', whiteSpace: 'normal', textAlign: 'left' }}
            onClick={() => navigate(`/films/${record.film!.id}`)}
          >
            {record.film.nameRu || record.film.nameEn || `KP ${record.film.kinopoiskId}`}
          </Button>
        ) : (
          <span className="faint">—</span>
        ),
    },
    {
      title: 'Ошибка',
      dataIndex: 'lastError',
      key: 'lastError',
      width: 250,
      render: (value: string | null) =>
        value ? (
          <Tooltip title={value}>
            <span className="danger-text cell-ellipsis" style={{ display: 'block', maxWidth: 240 }}>
              {value}
            </span>
          </Tooltip>
        ) : (
          <span className="faint">—</span>
        ),
    },
    {
      title: 'Следующая попытка',
      dataIndex: 'nextAttemptAt',
      key: 'nextAttemptAt',
      width: 170,
      render: (value: string, record) =>
        record.status === 'processing' ? (
          <span className="muted">сейчас…</span>
        ) : (
          <span className="muted">{formatDateTime(value)}</span>
        ),
    },
    {
      title: 'Создана',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 165,
      render: (value: string) => <span className="muted">{formatDateTime(value)}</span>,
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 125,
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
                aria-label="Повторить загрузку"
              />
            </Tooltip>
          )}
          <Popconfirm
            title="Удалить задачу из очереди?"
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
              aria-label="Удалить задачу"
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
        title="Kinopoisk"
        description="Ручная загрузка карточки по kinopoiskId или ссылке на страницу Кинопоиска, очередь на автоматическую загрузку и настройки прокси изображений. Ключ Kinopoisk API задаётся только в окружении сервера и здесь не показывается."
        actions={
          <Button
            icon={<ReloadOutlined />}
            loading={settingsQuery.isFetching || queueQuery.isFetching}
            onClick={() => void refreshKinopoiskData()}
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
          {!settings.apiKeyConfigured && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message="KINOPOISK_API_TOKEN не задан"
              description="Ручная и автоматическая загрузка недоступны, пока в .env на сервере не указан ключ Kinopoisk API. После изменения .env перезапустите backend: docker compose up -d backend."
            />
          )}

          <div className="dash-grid" style={{ marginBottom: 16 }}>
            <Card
              className="section-card"
              title={
                <Space>
                  <CloudDownloadOutlined />
                  Ручная загрузка из Kinopoisk
                </Space>
              }
            >
              <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
                Запрос идёт на <span className="mono">/api/v2.2/films/&#123;kinopoiskId&#125;</span> с ключом
                из окружения. Preview показывает diff и ничего не сохраняет; «Получить и импортировать»
                обновляет карточку с учётом fieldOverrides и source=manual. Вместо ID можно вставить
                ссылку на страницу фильма или сериала Кинопоиска (например,{' '}
                <span className="mono">{KINOPOISK_URL_EXAMPLE}</span>) — ID извлечётся из неё автоматически.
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
              <Card className="section-card" title="Очередь загрузки">
                <div className="meta-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', marginBottom: 0 }}>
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
                    <div className="meta-tile-value" style={{ color: counts.failed > 0 ? '#ff8b83' : undefined }}>
                      {formatNumber(counts.failed)}
                    </div>
                  </div>
                </div>
              </Card>
              <Card className="section-card" title="Авто-режим">
                <Space wrap style={{ marginBottom: 10 }}>
                  {settings.autoEnabled ? (
                    <Tag color="green">Включён</Tag>
                  ) : (
                    <Tag>Выключен</Tag>
                  )}
                  <span className="muted">
                    каждые {settings.autoIntervalMinutes} мин · до {settings.autoBatchSize} фильмов ·
                    пауза {formatNumber(settings.autoDelayMs)} мс
                  </span>
                </Space>
                <div className="field-hint">
                  {settings.lastAutoRunAt
                    ? `Последний запуск: ${formatDateTime(settings.lastAutoRunAt)}`
                    : 'Авто-воркер ещё не запускался.'}{' '}
                  За один запуск берётся не больше {settings.autoBatchSize} задач, между запросами к API
                  выдерживается пауза. Ошибки повторяются до {settings.autoMaxAttempts} попыток.
                </div>
              </Card>
            </div>
          </div>

          <Form<SettingsFormValues>
            form={form}
            layout="vertical"
            requiredMark={false}
            onFinish={(values) => settingsMutation.mutate(values)}
          >
            <div className="dash-grid" style={{ marginBottom: 4 }}>
              <Card
                className="section-card"
                title="Автоматическая загрузка очереди"
                style={{ marginBottom: 16 }}
              >
                <Row gutter={[16, 0]}>
                  <Col xs={24}>
                    <Form.Item
                      label="Авто-режим"
                      name="autoEnabled"
                      valuePropName="checked"
                      extra="Выключен по умолчанию. При включении воркер обрабатывает очередь, начиная с ближайшей минуты."
                    >
                      <Switch />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={6}>
                    <Form.Item label="Интервал, мин" name="autoIntervalMinutes">
                      <InputNumber min={1} max={1440} precision={0} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={6}>
                    <Form.Item label="Фильмов за запуск" name="autoBatchSize">
                      <InputNumber min={1} max={25} precision={0} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={6}>
                    <Form.Item label="Пауза, мс" name="autoDelayMs">
                      <InputNumber min={0} max={60000} step={500} precision={0} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={6}>
                    <Form.Item label="Попыток при ошибке" name="autoMaxAttempts">
                      <InputNumber min={1} max={10} precision={0} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                </Row>
                <div className="field-hint">
                  Ключ API не настраивается здесь: он задаётся в <span className="mono">.env</span> как{' '}
                  <span className="mono">KINOPOISK_API_TOKEN</span>. Учитывайте лимиты вашего тарифа
                  kinopoiskapiunofficial.tech — начните с большого интервала и малого батча.
                </div>
              </Card>

              <Card
                className="section-card"
                title="Прокси изображений"
                style={{ marginBottom: 16 }}
              >
                <Form.Item
                  label="Переписывать ссылки на постеры"
                  name="imageProxyEnabled"
                  valuePropName="checked"
                  extra="Когда включено, публичный API, админка и экспорт профиля отдают URL на вашем домене вместо kinopoiskapiunofficial.tech и avatars.mds.yandex.net."
                >
                  <Switch />
                </Form.Item>
                <Form.Item
                  label="Публичный origin прокси"
                  name="imageProxyBaseUrl"
                  rules={[
                    { required: true, message: 'Укажите origin, например https://api.dispatcherio.ru' },
                    {
                      pattern: /^https?:\/\/[^\s]+$/i,
                      message: 'Нужен http(s)-origin, например https://api.dispatcherio.ru',
                    },
                  ]}
                  extra="Origin без /images. Nginx этого стека проксирует /images/ и /get-kinopoisk-image/ в backend, backend следует 302 на avatars.mds.yandex.net и отдаёт картинку сам."
                >
                  <Input placeholder="https://api.dispatcherio.ru" maxLength={512} />
                </Form.Item>
                <Alert
                  type="info"
                  showIcon
                  message="Пример после сохранения"
                  description={
                    <div style={{ display: 'grid', gap: 4 }}>
                      <code style={{ overflowWrap: 'anywhere', fontSize: 12 }}>
                        https://kinopoiskapiunofficial.tech/images/posters/kp/666.jpg
                      </code>
                      <span className="faint">→</span>
                      <code style={{ overflowWrap: 'anywhere', fontSize: 12, color: '#6bf0b7' }}>
                        {proxyBase || 'https://api.dispatcherio.ru'}/images/posters/kp/666.jpg
                      </code>
                      <code style={{ overflowWrap: 'anywhere', fontSize: 12 }}>
                        https://avatars.mds.yandex.net/get-kinopoisk-image/…
                      </code>
                      <span className="faint">→</span>
                      <code style={{ overflowWrap: 'anywhere', fontSize: 12, color: '#6bf0b7' }}>
                        {proxyBase || 'https://api.dispatcherio.ru'}/get-kinopoisk-image/…
                      </code>
                    </div>
                  }
                />
                {proxyBase && (
                  <Space wrap style={{ marginTop: 12 }}>
                    <Button
                      href={`${proxyBase}/images/posters/kp/666.jpg`}
                      target="_blank"
                      rel="noreferrer"
                      size="small"
                    >
                      Открыть тестовый постер
                    </Button>
                    <span className="field-hint">
                      Если сменить origin, не забудьте настроить для него DNS и Nginx-маршруты.
                    </span>
                  </Space>
                )}
              </Card>
            </div>

            <div className="editor-footer" style={{ marginBottom: 18 }}>
              <Button type="primary" htmlType="submit" loading={settingsMutation.isPending}>
                Сохранить настройки
              </Button>
              <span className="field-hint">
                Настройки применяются без перезапуска backend. Для маршрутов прокси в Nginx пересоберите
                nginx: docker compose up -d --build nginx.
              </span>
            </div>
          </Form>

          <Card
            className="section-card"
            title="Очередь загрузки"
            extra={
              <Select<KinopoiskQueueStatus>
                allowClear
                placeholder="Все статусы"
                options={STATUS_OPTIONS}
                value={queueStatus}
                style={{ width: 180 }}
                onChange={(value) => {
                  setQueueStatus(value);
                  setQueuePage(1);
                }}
              />
            }
          >
            <div className="filter-bar" style={{ marginBottom: 14 }}>
              <Input.TextArea
                rows={2}
                placeholder={`kinopoiskId или ссылки Кинопоиска: 301, 666, 900-950, ${KINOPOISK_URL_EXAMPLE} (через запятую, пробел или перенос строки)`}
                value={queueInput}
                onChange={(event) => setQueueInput(event.target.value)}
                style={{ flex: '1 1 360px', minWidth: 260 }}
              />
              <Space wrap>
                <Checkbox
                  checked={refetchDone}
                  onChange={(event) => setRefetchDone(event.target.checked)}
                >
                  Перезапросить уже обработанные
                </Checkbox>
                <Button
                  type="primary"
                  icon={<CloudDownloadOutlined />}
                  loading={enqueueMutation.isPending}
                  disabled={!queueInput.trim()}
                  onClick={handleEnqueue}
                >
                  Добавить в очередь
                </Button>
              </Space>
            </div>

            {!settings.autoEnabled && counts.pending > 0 && (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 14 }}
                message="Авто-режим выключен: задачи ждут своей очереди."
                description="Включите «Авто-режим» в настройках выше и сохраните — воркер начнёт обрабатывать очередь автоматически. Ручная загрузка конкретного kinopoiskId работает независимо от очереди."
              />
            )}
            {queueQuery.isError && (
              <ErrorPanel error={queueQuery.error} onRetry={() => void queueQuery.refetch()} />
            )}
            <Table<KinopoiskQueueItem>
              className="card-table"
              rowKey="id"
              columns={queueColumns}
              dataSource={queueQuery.data?.items ?? []}
              loading={queueQuery.isLoading}
              scroll={{ x: 1280 }}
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
              Очередь хранится в PostgreSQL и переживает перезапуск. Задачи, прерванные рестартом,
              возвращаются в PENDING. Повторный enqueue уже существующего kinopoiskId по умолчанию
              пропускается; включите «Перезапросить…», чтобы обновить карточку из источника. В поле
              добавления можно вставлять ссылки на страницы Кинопоиска (например,{' '}
              <span className="mono">{KINOPOISK_URL_EXAMPLE}</span>) — ID извлекаются автоматически.
            </Typography.Paragraph>
          </Card>
        </>
      ) : null}
    </>
  );
};
