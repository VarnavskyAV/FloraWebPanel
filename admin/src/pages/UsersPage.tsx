import {
  EditOutlined,
  ReloadOutlined,
  SearchOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Avatar,
  Button,
  Drawer,
  Input,
  Modal,
  Result,
  Select,
  Skeleton,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  type TableProps,
} from 'antd';
import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import type { ApiRole, Paginated, User, UserStatus } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { ErrorPanel, PageHead } from '../components/ui';
import { UserEditModal } from '../components/user/UserEditModal';
import { UserResetModal } from '../components/user/UserResetModal';
import {
  deviceTypeLabels,
  formatDateTime,
  formatNumber,
  roleColor,
  roleLabel,
} from '../utils/format';

const ROLE_OPTIONS: Array<{ value: ApiRole; label: string }> = [
  { value: 'user', label: 'Пользователь' },
  { value: 'moderator', label: 'Модератор' },
  { value: 'admin', label: 'Администратор' },
];

export const UsersPage = () => {
  const { user: currentUser, refreshUser } = useAuth();
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const isAdmin = currentUser?.role === 'admin';

  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [role, setRole] = useState<ApiRole | undefined>();
  const [status, setStatus] = useState<UserStatus | undefined>();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [blockTarget, setBlockTarget] = useState<User | null>(null);
  const [blockReason, setBlockReason] = useState('');

  const usersQuery = useQuery<Paginated<User>>({
    queryKey: ['users', { q, role, status, page, limit }],
    queryFn: () =>
      api.get<Paginated<User>>('/admin/users', {
        params: { q: q || undefined, role, status, page, limit },
      }),
    enabled: isAdmin,
  });

  const detailQuery = useQuery<User>({
    queryKey: ['user-detail', detailId],
    queryFn: () => api.get<User>(`/admin/users/${detailId}`),
    enabled: isAdmin && Boolean(detailId),
  });

  const editQuery = useQuery<User>({
    queryKey: ['user-detail', editId],
    queryFn: () => api.get<User>(`/admin/users/${editId}`),
    enabled: isAdmin && Boolean(editId),
  });

  const roleMutation = useMutation({
    mutationFn: ({ id, role: nextRole }: { id: string; role: ApiRole }) =>
      api.patch<User>(`/admin/users/${id}/role`, { role: nextRole }),
    onSuccess: async (_, variables) => {
      message.success(`Роль пользователя изменена на «${roleLabel[variables.role]}»`);
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['user-detail', variables.id] });
      if (variables.id === currentUser?.id) {
        await refreshUser().catch(() => undefined);
      }
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось изменить роль')),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus, reason }: { id: string; nextStatus: UserStatus; reason?: string }) =>
      api.patch<User>(`/admin/users/${id}/status`, { status: nextStatus, reason }),
    onSuccess: (_, variables) => {
      message.success(variables.nextStatus === 'blocked' ? 'Аккаунт заблокирован' : 'Аккаунт разблокирован');
      setBlockTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['user-detail', variables.id] });
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось изменить статус')),
  });

  if (!isAdmin) {
    return (
      <Result
        status="403"
        title="Доступ только для администратора"
        subTitle="Раздел пользователей содержит персональные данные, поэтому открыт только роли admin."
      />
    );
  }

  const applySearch = (value: string) => {
    setQ(value.trim());
    setPage(1);
  };

  const columns: TableProps<User>['columns'] = [
    {
      title: 'Пользователь',
      key: 'user',
      width: 280,
      render: (_, record) => (
        <div className="poster-cell">
          <Avatar
            size={40}
            src={record.avatarUri || undefined}
            style={{ background: 'linear-gradient(135deg, #2c8f75, #1b5755)', color: '#eafff7', flex: '0 0 40px' }}
            icon={<UserOutlined />}
          >
            {(record.nickname || record.email).slice(0, 1).toUpperCase()}
          </Avatar>
          <div style={{ minWidth: 0 }}>
            <div className="cell-title cell-ellipsis">{record.nickname}</div>
            <div className="cell-sub cell-ellipsis">{record.email}</div>
          </div>
        </div>
      ),
    },
    {
      title: 'Роль',
      key: 'role',
      width: 160,
      render: (_, record) => (
        <Select<ApiRole>
          size="small"
          value={record.role}
          style={{ width: 148 }}
          options={ROLE_OPTIONS}
          loading={roleMutation.isPending && roleMutation.variables?.id === record.id}
          onChange={(nextRole) => {
            if (nextRole !== record.role) roleMutation.mutate({ id: record.id, role: nextRole });
          }}
        />
      ),
    },
    {
      title: 'Статус',
      key: 'status',
      width: 150,
      render: (_, record) =>
        record.status === 'blocked' ? (
          <Tooltip title={record.blockReason || 'Причина не указана'}>
            <Tag color="red">Заблокирован</Tag>
          </Tooltip>
        ) : (
          <Tag color="green">Активен</Tag>
        ),
    },
    {
      title: 'Устройства',
      key: 'devices',
      width: 110,
      render: (_, record) => (
        <span className="muted">
          {record.devices?.length ?? 0} · {record.devices?.map((d) => deviceTypeLabels[d.type]).join(', ') || '—'}
        </span>
      ),
    },
    {
      title: 'Активность',
      key: 'counts',
      width: 220,
      render: (_, record) =>
        record.counts ? (
          <div className="muted" style={{ fontSize: 12 }}>
            событий {formatNumber(record.counts.activityEvents)} · избранное{' '}
            {formatNumber(record.counts.favorites)}
            {record.activityAdjusted && (
              <Tooltip title="Счётчики скорректированы администратором вручную">
                <Tag color="gold" style={{ marginInlineStart: 6 }}>
                  изм.
                </Tag>
              </Tooltip>
            )}
          </div>
        ) : (
          '—'
        ),
    },
    {
      title: 'Последний вход',
      dataIndex: 'lastLoginAt',
      key: 'lastLoginAt',
      width: 150,
      render: (value: string | null) => <span className="muted">{formatDateTime(value)}</span>,
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 300,
      fixed: 'right',
      render: (_, record) => {
        const self = record.id === currentUser?.id;
        return (
          <Space size={4} wrap>
            <Button
              size="small"
              icon={<EditOutlined />}
              onClick={() => setEditId(record.id)}
            >
              Изменить
            </Button>
            <Button size="small" onClick={() => setDetailId(record.id)}>
              Карточка
            </Button>
            {record.status === 'blocked' ? (
              <Button
                size="small"
                onClick={() => statusMutation.mutate({ id: record.id, nextStatus: 'active' })}
                loading={statusMutation.isPending && statusMutation.variables?.id === record.id}
              >
                Разблокировать
              </Button>
            ) : (
              <Tooltip title={self ? 'Нельзя заблокировать собственную учётную запись' : undefined}>
                <Button
                  size="small"
                  danger
                  disabled={self}
                  onClick={() => {
                    setBlockReason('');
                    setBlockTarget(record);
                  }}
                >
                  Заблокировать
                </Button>
              </Tooltip>
            )}
          </Space>
        );
      },
    },
  ];

  const detail = detailQuery.data;

  return (
    <>
      <PageHead
        kicker="Аудитория"
        title="Пользователи"
        description="Список аккаунтов, редактирование профиля и активности, сброс данных, роли и блокировка. Сырые события и история просмотров здесь намеренно не показываются — только агрегированные счётчики."
        actions={
          <Button
            icon={<ReloadOutlined />}
            loading={usersQuery.isFetching}
            onClick={() => void usersQuery.refetch()}
          >
            Обновить
          </Button>
        }
      />

      {usersQuery.isError && (
        <ErrorPanel error={usersQuery.error} onRetry={() => void usersQuery.refetch()} />
      )}

      <div className="filter-bar">
        <Input.Search
          allowClear
          prefix={<SearchOutlined className="muted" />}
          placeholder="Поиск по email или никнейму"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          onSearch={applySearch}
          style={{ maxWidth: 360 }}
        />
        <Select<ApiRole>
          allowClear
          placeholder="Все роли"
          value={role}
          options={ROLE_OPTIONS}
          style={{ width: 190 }}
          onChange={(value) => {
            setRole(value);
            setPage(1);
          }}
        />
        <Select<UserStatus>
          allowClear
          placeholder="Все статусы"
          value={status}
          options={[
            { value: 'active', label: 'Активные' },
            { value: 'blocked', label: 'Заблокированные' },
          ]}
          style={{ width: 190 }}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
      </div>

      <Table<User>
        className="card-table"
        rowKey="id"
        columns={columns}
        dataSource={usersQuery.data?.items ?? []}
        loading={usersQuery.isLoading}
        scroll={{ x: 1360 }}
        pagination={{
          current: page,
          pageSize: limit,
          total: usersQuery.data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50],
          showTotal: (total) => `Всего пользователей: ${total}`,
          onChange: (nextPage, nextLimit) => {
            setPage(nextPage);
            setLimit(nextLimit);
          },
        }}
      />

      <Drawer
        open={Boolean(detailId)}
        width={560}
        title="Карточка пользователя"
        onClose={() => setDetailId(null)}
        destroyOnHidden
      >
        {detailQuery.isLoading ? (
          <Skeleton active paragraph={{ rows: 8 }} />
        ) : detailQuery.isError ? (
          <ErrorPanel error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />
        ) : detail ? (
          <>
            <div className="poster-cell" style={{ marginBottom: 22 }}>
              <Avatar
                size={64}
                src={detail.avatarUri || undefined}
                style={{ background: 'linear-gradient(135deg, #2c8f75, #1b5755)', color: '#eafff7', flex: '0 0 64px', fontSize: 24 }}
                icon={<UserOutlined />}
              >
                {(detail.nickname || detail.email).slice(0, 1).toUpperCase()}
              </Avatar>
              <div style={{ minWidth: 0 }}>
                <Typography.Title level={4} style={{ margin: 0 }}>
                  {detail.nickname}
                </Typography.Title>
                <div className="muted">{detail.email}</div>
                <Space size={6} style={{ marginTop: 8 }}>
                  <Tag color={roleColor[detail.role]}>{roleLabel[detail.role]}</Tag>
                  {detail.status === 'blocked' ? <Tag color="red">Заблокирован</Tag> : <Tag color="green">Активен</Tag>}
                </Space>
              </div>
            </div>

            <Space wrap style={{ marginBottom: 18 }}>
              <Button
                type="primary"
                ghost
                icon={<EditOutlined />}
                onClick={() => setEditId(detail.id)}
              >
                Редактировать
              </Button>
              <Tooltip
                title={
                  detail.id === currentUser?.id
                    ? 'Нельзя очистить данные собственной учётной записи'
                    : undefined
                }
              >
                <span>
                  <Button
                    danger
                    disabled={detail.id === currentUser?.id}
                    onClick={() => setResetTarget(detail)}
                  >
                    Очистить данные
                  </Button>
                </span>
              </Tooltip>
            </Space>

            {detail.status === 'blocked' && detail.blockReason && (
              <Alert
                type="error"
                showIcon
                message="Причина блокировки"
                description={detail.blockReason}
                style={{ marginBottom: 16 }}
              />
            )}

            <div className="meta-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
              <div className="meta-tile">
                <div className="meta-tile-label">ID</div>
                <div className="meta-tile-value mono">{detail.id}</div>
              </div>
              <div className="meta-tile">
                <div className="meta-tile-label">ID профиля клиента</div>
                <div className="meta-tile-value mono">{detail.profileId || '—'}</div>
              </div>
              <div className="meta-tile">
                <div className="meta-tile-label">Создан</div>
                <div className="meta-tile-value">{formatDateTime(detail.createdAt)}</div>
              </div>
              <div className="meta-tile">
                <div className="meta-tile-label">Последний вход</div>
                <div className="meta-tile-value">{formatDateTime(detail.lastLoginAt)}</div>
              </div>
              <div className="meta-tile">
                <div className="meta-tile-label">Создан в профиле клиента</div>
                <div className="meta-tile-value">{formatDateTime(detail.profileCreatedAt)}</div>
              </div>
              <div className="meta-tile">
                <div className="meta-tile-label">Последний вход в профиле</div>
                <div className="meta-tile-value">{formatDateTime(detail.profileLastLoginAt)}</div>
              </div>
            </div>

            <div className="tab-section-title">Агрегированные счётчики</div>
            <div className="meta-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
              {detail.counts && (
                <>
                  <div className="meta-tile">
                    <div className="meta-tile-label">activityEvents</div>
                    <div className="meta-tile-value">{formatNumber(detail.counts.activityEvents)}</div>
                  </div>
                  <div className="meta-tile">
                    <div className="meta-tile-label">Сессии</div>
                    <div className="meta-tile-value">{formatNumber(detail.counts.sessions)}</div>
                  </div>
                  <div className="meta-tile">
                    <div className="meta-tile-label">Избранное</div>
                    <div className="meta-tile-value">{formatNumber(detail.counts.favorites)}</div>
                  </div>
                  <div className="meta-tile">
                    <div className="meta-tile-label">История / resume</div>
                    <div className="meta-tile-value">
                      {formatNumber(detail.counts.watchHistory)} / {formatNumber(detail.counts.resumePoints)}
                    </div>
                  </div>
                </>
              )}
            </div>
            {detail.activityAdjusted && detail.baseCounts && (
              <Alert
                type="info"
                showIcon
                style={{ marginTop: 12 }}
                message="Счётчики скорректированы вручную"
                description={`Фактически в БД: события ${formatNumber(detail.baseCounts.activityEvents)}, сессии ${formatNumber(detail.baseCounts.sessions)}, избранное ${formatNumber(detail.baseCounts.favorites)}, история ${formatNumber(detail.baseCounts.watchHistory)}, resume ${formatNumber(detail.baseCounts.resumePoints)}. Аналитика использует фактические события.`}
              />
            )}

            <div className="tab-section-title">Устройства</div>
            <Table
              size="small"
              rowKey="id"
              pagination={false}
              locale={{ emptyText: 'Устройств пока нет' }}
              dataSource={detail.devices ?? []}
              columns={[
                { title: 'Название', dataIndex: 'name', key: 'name' },
                { title: 'Тип', dataIndex: 'type', key: 'type', render: (type: string) => deviceTypeLabels[type] ?? type },
                { title: 'Last seen', dataIndex: 'lastSeenAt', key: 'lastSeenAt', render: (value: string) => formatDateTime(value) },
              ]}
            />
            <div className="field-hint" style={{ marginTop: 12 }}>
              Сырые события, история просмотров и поисковые запросы не раскрываются в админке: это персональные данные.
              Администратор может скорректировать отображаемые счётчики и очистить данные пользователя; пользователь
              по-прежнему может выгрузить или удалить их самостоятельно через /api/v1/profile.
            </div>
          </>
        ) : null}
      </Drawer>

      <Modal
        open={Boolean(blockTarget)}
        title={blockTarget ? `Заблокировать ${blockTarget.nickname}?` : 'Блокировка'}
        okText="Заблокировать"
        okButtonProps={{ danger: true, loading: statusMutation.isPending }}
        cancelText="Отмена"
        onCancel={() => setBlockTarget(null)}
        onOk={() => {
          if (blockTarget) {
            statusMutation.mutate({
              id: blockTarget.id,
              nextStatus: 'blocked',
              reason: blockReason.trim() || undefined,
            });
          }
        }}
      >
        <Typography.Paragraph type="secondary">
          Пользователь сразу потеряет доступ: все его refresh-токены будут отозваны, активные WebSocket-сессии
          закрыты, а вход станет невозможен до разблокировки.
        </Typography.Paragraph>
        <Input.TextArea
          rows={3}
          maxLength={500}
          showCount
          placeholder="Причина блокировки (необязательно, до 500 символов)"
          value={blockReason}
          onChange={(event) => setBlockReason(event.target.value)}
        />
      </Modal>

      <UserEditModal
        open={Boolean(editId)}
        user={editQuery.data ?? null}
        loading={editQuery.isLoading}
        error={editQuery.error}
        onRetry={() => void editQuery.refetch()}
        onClose={() => setEditId(null)}
        onRequestReset={(target) => {
          setEditId(null);
          setResetTarget(target);
        }}
      />

      <UserResetModal
        target={resetTarget}
        onClose={() => setResetTarget(null)}
      />
    </>
  );
};
