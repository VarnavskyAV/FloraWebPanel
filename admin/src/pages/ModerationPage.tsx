import { DeleteOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  App,
  Alert,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Skeleton,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
  type TableProps,
} from 'antd';
import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import type {
  AuditEntry,
  BlocklistEntry,
  FilmSubmission,
  FilmSubmissionApproveResult,
  FilmSubmissionStatus,
  Paginated,
} from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { ErrorPanel, PageHead } from '../components/ui';
import { formatDateTime, formatJsonPreview, formatNumber } from '../utils/format';

interface BlocklistFormValues {
  kinopoiskId: number;
  title?: string;
  reason?: string;
}

const ENTITY_TYPE_OPTIONS = [
  { value: 'film', label: 'film' },
  { value: 'user', label: 'user' },
  { value: 'collection', label: 'collection' },
  { value: 'device', label: 'device' },
  { value: 'content_blocklist', label: 'content_blocklist' },
  { value: 'device_link_code', label: 'device_link_code' },
  { value: 'film_import', label: 'film_import' },
];

const BlocklistTab = () => {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<BlocklistFormValues>();
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [modalOpen, setModalOpen] = useState(false);

  const query = useQuery<Paginated<BlocklistEntry>>({
    queryKey: ['blocklist', { q, page, limit }],
    queryFn: () =>
      api.get<Paginated<BlocklistEntry>>('/admin/blocklist', {
        params: { q: q || undefined, page, limit },
      }),
  });

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['blocklist'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-films'] }),
      queryClient.invalidateQueries({ queryKey: ['metrics-overview'] }),
    ]);
  };

  const createMutation = useMutation({
    mutationFn: (values: { kinopoiskId: number; title?: string; reason?: string }) =>
      api.post<BlocklistEntry>('/admin/blocklist', values),
    onSuccess: async () => {
      message.success('Запись добавлена в блоклист; существующий фильм заблокирован');
      setModalOpen(false);
      form.resetFields();
      await invalidate();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось добавить запись')),
  });

  const activeMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch<BlocklistEntry>(`/admin/blocklist/${id}`, { isActive }),
    onSuccess: async (_, variables) => {
      message.success(
        variables.isActive
          ? 'Запись активна; существующий фильм снова заблокирован'
          : 'Запись деактивирована. Уже заблокированный фильм автоматически не разблокируется',
      );
      await invalidate();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось изменить запись')),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/admin/blocklist/${id}`),
    onSuccess: async () => {
      message.success('Запись удалена из блоклиста');
      await invalidate();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось удалить запись')),
  });

  const columns: TableProps<BlocklistEntry>['columns'] = [
    {
      title: 'Kinopoisk ID',
      dataIndex: 'kinopoiskId',
      key: 'kinopoiskId',
      width: 130,
      render: (value: number | string) => <span className="mono">{value}</span>,
    },
    {
      title: 'Название',
      dataIndex: 'title',
      key: 'title',
      width: 250,
      render: (value: string | null) => value || <span className="faint">—</span>,
    },
    {
      title: 'Причина',
      dataIndex: 'reason',
      key: 'reason',
      width: 300,
      render: (value: string | null) => <span className="muted">{value || '—'}</span>,
    },
    {
      title: 'Активна',
      key: 'isActive',
      width: 110,
      render: (_, record) => (
        <Switch
          size="small"
          checked={record.isActive}
          loading={activeMutation.isPending && activeMutation.variables?.id === record.id}
          onChange={(checked) => activeMutation.mutate({ id: record.id, isActive: checked })}
        />
      ),
    },
    {
      title: 'Кто добавил',
      key: 'creator',
      width: 200,
      render: (_, record) =>
        record.creator ? (
          <span className="muted">{record.creator.email}</span>
        ) : (
          <span className="faint">—</span>
        ),
    },
    {
      title: 'Изменена',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 165,
      render: (value: string) => <span className="muted">{formatDateTime(value)}</span>,
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 90,
      fixed: 'right',
      render: (_, record) => (
        <Popconfirm
          title="Удалить запись из блоклиста?"
          description="Фильм при этом не разблокируется автоматически — используйте кнопку «Разблокировать» в его карточке."
          okText="Удалить"
          cancelText="Отмена"
          okButtonProps={{ danger: true }}
          onConfirm={() => deleteMutation.mutate(record.id)}
        >
          <Button
            size="small"
            danger
            icon={<DeleteOutlined />}
            loading={deleteMutation.isPending && deleteMutation.variables === record.id}
            aria-label="Удалить запись блоклиста"
          />
        </Popconfirm>
      ),
    },
  ];

  return (
    <>
      <Space wrap style={{ marginBottom: 14 }}>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => {
            form.resetFields();
            setModalOpen(true);
          }}
        >
          Добавить в блоклист
        </Button>
        <span className="field-hint" style={{ alignSelf: 'center' }}>
          Активная запись применяется к новым импортам и сразу блокирует существующий фильм.
        </span>
      </Space>

      {query.isError && <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />}
      <div className="filter-bar">
        <Input.Search
          allowClear
          prefix={<SearchOutlined className="muted" />}
          placeholder="kinopoiskId, название или причина"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          onSearch={(value) => {
            setQ(value.trim());
            setPage(1);
          }}
          style={{ maxWidth: 360 }}
        />
        <span style={{ flex: 1 }} />
        <Button icon={<ReloadOutlined />} loading={query.isFetching} onClick={() => void query.refetch()}>
          Обновить
        </Button>
      </div>

      <Table<BlocklistEntry>
        className="card-table"
        rowKey="id"
        columns={columns}
        dataSource={query.data?.items ?? []}
        loading={query.isLoading}
        scroll={{ x: 1150 }}
        pagination={{
          current: page,
          pageSize: limit,
          total: query.data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50],
          showTotal: (total) => `Всего записей: ${total}`,
          onChange: (nextPage, nextLimit) => {
            setPage(nextPage);
            setLimit(nextLimit);
          },
        }}
      />

      <Modal
        open={modalOpen}
        title="Добавить в блоклист"
        okText="Добавить"
        cancelText="Отмена"
        okButtonProps={{ loading: createMutation.isPending }}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        destroyOnHidden
      >
        <Form<BlocklistFormValues>
          form={form}
          layout="vertical"
          requiredMark={false}
          onFinish={(values) =>
            createMutation.mutate({
              kinopoiskId: values.kinopoiskId,
              title: values.title?.trim() || undefined,
              reason: values.reason?.trim() || undefined,
            })
          }
        >
          <Form.Item
            label="Kinopoisk ID"
            name="kinopoiskId"
            rules={[{ required: true, message: 'Укажите kinopoiskId' }]}
          >
            <InputNumber min={1} precision={0} style={{ width: '100%' }} placeholder="301" />
          </Form.Item>
          <Form.Item label="Название для памяти" name="title">
            <Input maxLength={500} placeholder="Необязательно" />
          </Form.Item>
          <Form.Item
            label="Причина"
            name="reason"
            extra="Попадёт в films.blocked_reason и будет видна администраторам."
          >
            <Input.TextArea rows={3} maxLength={500} showCount placeholder="Например, «Нарушение прав правообладателя»" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};

const AuditTab = () => {
  const [searchInput, setSearchInput] = useState('');
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const query = useQuery<Paginated<AuditEntry>>({
    queryKey: ['audit-log', { action, entityType, page, limit }],
    queryFn: () =>
      api.get<Paginated<AuditEntry>>('/admin/audit-log', {
        params: { action: action || undefined, entityType, page, limit },
      }),
  });

  const columns: TableProps<AuditEntry>['columns'] = [
    {
      title: 'Время',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 170,
      render: (value: string) => <span className="muted">{formatDateTime(value)}</span>,
    },
    {
      title: 'Кто',
      dataIndex: 'actorEmail',
      key: 'actorEmail',
      width: 230,
      render: (value: string | null) => value || <span className="faint">система / удалённый аккаунт</span>,
    },
    {
      title: 'Действие',
      dataIndex: 'action',
      key: 'action',
      width: 220,
      render: (value: string) => <Tag color="geekblue">{value}</Tag>,
    },
    {
      title: 'Объект',
      key: 'entity',
      width: 300,
      render: (_, record) => (
        <div>
          <div className="cell-title">{record.entityType}</div>
          <div className="cell-sub mono">{record.entityId || '—'}</div>
        </div>
      ),
    },
    {
      title: 'Metadata',
      dataIndex: 'metadata',
      key: 'metadata',
      render: (value: unknown) => (
        <span className="mono faint" style={{ fontSize: 12 }}>
          {formatJsonPreview(value, 120)}
        </span>
      ),
    },
    {
      title: 'IP',
      dataIndex: 'ipAddress',
      key: 'ipAddress',
      width: 130,
      render: (value: string | null) => <span className="mono muted">{value || '—'}</span>,
    },
  ];

  return (
    <>
      {query.isError && <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />}
      <div className="filter-bar">
        <Input.Search
          allowClear
          prefix={<SearchOutlined className="muted" />}
          placeholder="Фильтр по action (например, film.block)"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          onSearch={(value) => {
            setAction(value.trim());
            setPage(1);
          }}
          style={{ maxWidth: 340 }}
        />
        <Select
          allowClear
          placeholder="Тип объекта"
          options={ENTITY_TYPE_OPTIONS}
          value={entityType}
          style={{ width: 220 }}
          onChange={(value) => {
            setEntityType(value);
            setPage(1);
          }}
        />
        <span style={{ flex: 1 }} />
        <Button icon={<ReloadOutlined />} loading={query.isFetching} onClick={() => void query.refetch()}>
          Обновить
        </Button>
      </div>
      <Table<AuditEntry>
        className="card-table"
        rowKey="id"
        columns={columns}
        dataSource={query.data?.items ?? []}
        loading={query.isLoading}
        scroll={{ x: 1150 }}
        pagination={{
          current: page,
          pageSize: limit,
          total: query.data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50],
          showTotal: (total) => `Записей аудита: ${total}`,
          onChange: (nextPage, nextLimit) => {
            setPage(nextPage);
            setLimit(nextLimit);
          },
        }}
        expandable={{
          expandedRowRender: (record) => (
            <pre className="json-view" style={{ maxHeight: 260 }}>
              {JSON.stringify(
                {
                  id: record.id,
                  actorId: record.actorId,
                  action: record.action,
                  entityType: record.entityType,
                  entityId: record.entityId,
                  metadata: record.metadata,
                  ipAddress: record.ipAddress,
                  createdAt: record.createdAt,
                },
                null,
                2,
              )}
            </pre>
          ),
        }}
      />
    </>
  );
};

const SUBMISSION_STATUS_META: Record<FilmSubmissionStatus, { label: string; color: string }> = {
  pending: { label: 'Ожидает', color: 'gold' },
  approved: { label: 'Одобрена', color: 'green' },
  rejected: { label: 'Отклонена', color: 'red' },
};

const SubmissionsTab = () => {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<FilmSubmissionStatus | undefined>('pending');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [comment, setComment] = useState('');

  const query = useQuery<Paginated<FilmSubmission>>({
    queryKey: ['film-submissions', { status, page, limit }],
    queryFn: () =>
      api.get<Paginated<FilmSubmission>>('/admin/film-submissions', {
        params: { status, page, limit },
      }),
  });

  const detailQuery = useQuery<FilmSubmission>({
    queryKey: ['film-submission', selectedId],
    queryFn: () => api.get<FilmSubmission>(`/admin/film-submissions/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  const closeReview = () => {
    setSelectedId(null);
    setComment('');
  };

  const invalidateAfterReview = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['film-submissions'] }),
      queryClient.invalidateQueries({ queryKey: ['film-submission'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-films'] }),
      queryClient.invalidateQueries({ queryKey: ['import-log'] }),
      queryClient.invalidateQueries({ queryKey: ['metrics-overview'] }),
    ]);
  };

  const approveMutation = useMutation({
    mutationFn: ({ id, comment: reviewComment }: { id: string; comment: string }) =>
      api.post<FilmSubmissionApproveResult>(`/admin/film-submissions/${id}/approve`, {
        comment: reviewComment.trim() || undefined,
      }),
    onSuccess: async (data) => {
      const item = data.import.items[0];
      const title = item?.title || data.submission.film?.nameRu || `KP ${data.submission.kinopoiskId ?? ''}`;
      message.success(
        data.import.summary.failed > 0
          ? `Заявка обработана с ошибкой импорта: ${item?.error || 'см. журнал импорта'}`
          : `Заявка одобрена, фильм «${title}» импортирован`,
      );
      closeReview();
      await invalidateAfterReview();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось одобрить заявку')),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, comment: reviewComment }: { id: string; comment: string }) =>
      api.post<FilmSubmission>(`/admin/film-submissions/${id}/reject`, {
        comment: reviewComment.trim() || undefined,
      }),
    onSuccess: async () => {
      message.success('Заявка отклонена');
      closeReview();
      await invalidateAfterReview();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось отклонить заявку')),
  });

  const columns: TableProps<FilmSubmission>['columns'] = [
    {
      title: 'Создана',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 165,
      render: (value: string) => <span className="muted">{formatDateTime(value)}</span>,
    },
    {
      title: 'Кто предложил',
      key: 'submitter',
      width: 230,
      render: (_, record) =>
        record.submitter ? (
          <div>
            <div className="cell-title">{record.submitter.nickname}</div>
            <div className="cell-sub">{record.submitter.email}</div>
          </div>
        ) : (
          <span className="faint">аккаунт удалён</span>
        ),
    },
    {
      title: 'kinopoiskId',
      dataIndex: 'kinopoiskId',
      key: 'kinopoiskId',
      width: 120,
      render: (value: number | string | null) =>
        value === null ? <span className="faint">—</span> : <span className="mono">{value}</span>,
    },
    {
      title: 'Данные',
      key: 'payload',
      width: 130,
      render: (_, record) =>
        record.payload !== null ? (
          <Tag color="cyan">JSON приложен</Tag>
        ) : (
          <Tag>только kinopoiskId</Tag>
        ),
    },
    {
      title: 'Комментарий пользователя',
      dataIndex: 'note',
      key: 'note',
      width: 260,
      render: (value: string | null) =>
        value ? <span className="cell-ellipsis" style={{ display: 'block', maxWidth: 250 }}>{value}</span> : <span className="faint">—</span>,
    },
    {
      title: 'Статус',
      dataIndex: 'status',
      key: 'status',
      width: 130,
      render: (value: FilmSubmissionStatus) => (
        <Tag color={SUBMISSION_STATUS_META[value].color}>{SUBMISSION_STATUS_META[value].label}</Tag>
      ),
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 125,
      fixed: 'right',
      render: (_, record) => (
        <Button
          size="small"
          type={record.status === 'pending' ? 'primary' : 'default'}
          ghost={record.status === 'pending'}
          onClick={() => {
            setComment('');
            setSelectedId(record.id);
          }}
        >
          {record.status === 'pending' ? 'Проверить' : 'Открыть'}
        </Button>
      ),
    },
  ];

  const detail = detailQuery.data;
  const processing = approveMutation.isPending || rejectMutation.isPending;

  return (
    <>
      <Typography.Paragraph type="secondary" style={{ marginBottom: 14 }}>
        Пользователи присылают заявки через <span className="mono">POST /api/v1/film-submissions</span>:
        kinopoiskId и/или сырой JSON Кинопоиска. Заявка не меняет каталог до одобрения. При одобрении
        с JSON импортируется он; без JSON backend запрашивает фильм у Kinopoisk API (нужен{' '}
        <span className="mono">KINOPOISK_API_TOKEN</span>). Ручные правки карточки защищены как обычно.
      </Typography.Paragraph>

      {query.isError && <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />}
      <div className="filter-bar">
        <Select<FilmSubmissionStatus>
          allowClear
          placeholder="Все статусы"
          value={status}
          style={{ width: 200 }}
          options={(Object.keys(SUBMISSION_STATUS_META) as FilmSubmissionStatus[]).map((value) => ({
            value,
            label: SUBMISSION_STATUS_META[value].label,
          }))}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
        <span style={{ flex: 1 }} />
        <Button icon={<ReloadOutlined />} loading={query.isFetching} onClick={() => void query.refetch()}>
          Обновить
        </Button>
      </div>
      <Table<FilmSubmission>
        className="card-table"
        rowKey="id"
        columns={columns}
        dataSource={query.data?.items ?? []}
        loading={query.isLoading}
        scroll={{ x: 1080 }}
        pagination={{
          current: page,
          pageSize: limit,
          total: query.data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50],
          showTotal: (total) => `Всего заявок: ${total}`,
          onChange: (nextPage, nextLimit) => {
            setPage(nextPage);
            setLimit(nextLimit);
          },
        }}
      />

      <Modal
        open={Boolean(selectedId)}
        title={detail ? `Заявка на фильм · KP ${detail.kinopoiskId ?? '—'}` : 'Заявка на фильм'}
        width={860}
        onCancel={closeReview}
        footer={[
          <Button key="close" onClick={closeReview}>
            Закрыть
          </Button>,
          ...(detail?.status === 'pending'
            ? [
                <Button
                  key="reject"
                  danger
                  loading={rejectMutation.isPending}
                  disabled={processing}
                  onClick={() =>
                    selectedId && rejectMutation.mutate({ id: selectedId, comment })
                  }
                >
                  Отклонить
                </Button>,
                <Button
                  key="approve"
                  type="primary"
                  loading={approveMutation.isPending}
                  disabled={processing}
                  onClick={() =>
                    selectedId && approveMutation.mutate({ id: selectedId, comment })
                  }
                >
                  {detail.payload !== null ? 'Одобрить и импортировать JSON' : 'Одобрить и загрузить из Kinopoisk'}
                </Button>,
              ]
            : []),
        ]}
      >
        {detailQuery.isLoading ? (
          <Skeleton active paragraph={{ rows: 8 }} />
        ) : detailQuery.isError ? (
          <ErrorPanel error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />
        ) : detail ? (
          <>
            <Space wrap style={{ marginBottom: 12 }}>
              <Tag color={SUBMISSION_STATUS_META[detail.status].color}>
                {SUBMISSION_STATUS_META[detail.status].label}
              </Tag>
              <Tag>kinopoiskId {detail.kinopoiskId ?? '—'}</Tag>
              <span className="muted">
                Предложил: {detail.submitter?.nickname || detail.submitter?.email || 'аккаунт удалён'}
              </span>
              <span className="faint">{formatDateTime(detail.createdAt)}</span>
            </Space>

            {detail.note && (
              <Typography.Paragraph style={{ marginBottom: 12 }}>
                <strong>Комментарий пользователя:</strong> {detail.note}
              </Typography.Paragraph>
            )}

            {detail.payload !== null ? (
              <>
                <div className="tab-section-title">Payload от пользователя (JSON)</div>
                <pre className="json-view" style={{ maxHeight: 320 }}>
                  {JSON.stringify(detail.payload, null, 2)}
                </pre>
              </>
            ) : (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 12 }}
                message="Пользователь не приложил JSON — только kinopoiskId"
                description="При одобрении backend запросит карточку через Kinopoisk API. Если KINOPOISK_API_TOKEN не задан, одобрение вернёт ошибку."
              />
            )}

            {detail.status === 'pending' ? (
              <div style={{ marginTop: 14 }}>
                <div className="tab-section-title">Комментарий модератора</div>
                <Input.TextArea
                  rows={2}
                  maxLength={2000}
                  showCount
                  placeholder="Необязательно. Для отклонения — причина, которую увидит пользователь."
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                />
              </div>
            ) : (
              <Alert
                type={detail.status === 'approved' ? 'success' : 'warning'}
                showIcon
                style={{ marginTop: 12 }}
                message={
                  detail.status === 'approved'
                    ? 'Заявка одобрена'
                    : 'Заявка отклонена'
                }
                description={
                  <span>
                    {detail.reviewComment || 'Комментарий не указан.'}
                    {detail.reviewedAt ? ` · ${formatDateTime(detail.reviewedAt)}` : ''}
                    {detail.reviewer ? ` · ${detail.reviewer.email}` : ''}
                  </span>
                }
              />
            )}

            {detail.filmId && (
              <Space wrap style={{ marginTop: 12 }}>
                <Button size="small" onClick={() => window.open(`/admin/films/${detail.filmId}`, '_blank')}>
                  Открыть карточку фильма
                </Button>
              </Space>
            )}
          </>
        ) : null}
      </Modal>
    </>
  );
};

export const ModerationPage = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  return (
    <>
      <PageHead
        kicker="Безопасность"
        title="Модерация"
        description="Блоклист контента, заявки пользователей на фильмы и аудит-лог действий администраторов. Аудит-лог доступен только роли admin и хранит снимок email актора даже после удаления аккаунта."
      />
      <Tabs
        items={[
          { key: 'submissions', label: 'Заявки на фильмы', children: <SubmissionsTab /> },
          { key: 'blocklist', label: 'Блоклист', children: <BlocklistTab /> },
          ...(isAdmin
            ? [{ key: 'audit', label: 'Аудит-лог', children: <AuditTab /> }]
            : []),
        ]}
      />
    </>
  );
};
