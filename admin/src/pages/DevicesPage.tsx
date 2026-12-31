import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  App,
  Button,
  Input,
  Popconfirm,
  Result,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  type TableProps,
} from 'antd';
import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import type { Device, DeviceType, LinkCode, Paginated } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { ErrorPanel, PageHead } from '../components/ui';
import {
  deviceTypeLabels,
  formatDateTime,
  linkStatusMeta,
} from '../utils/format';

const DEVICE_TYPE_OPTIONS = [
  { value: 'tv', label: 'ТВ' },
  { value: 'phone', label: 'Телефон' },
  { value: 'web', label: 'Web' },
];

const LINK_STATUS_OPTIONS = Object.entries(linkStatusMeta).map(([value, meta]) => ({
  value,
  label: meta.label,
}));

const DevicesTab = () => {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [type, setType] = useState<DeviceType | undefined>();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const query = useQuery<Paginated<Device>>({
    queryKey: ['admin-devices', { q, type, page, limit }],
    queryFn: () =>
      api.get<Paginated<Device>>('/admin/devices', {
        params: { q: q || undefined, type, page, limit },
      }),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/admin/devices/${id}`),
    onSuccess: () => {
      message.success('Устройство удалено');
      void queryClient.invalidateQueries({ queryKey: ['admin-devices'] });
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось удалить устройство')),
  });

  const columns: TableProps<Device>['columns'] = [
    {
      title: 'Устройство',
      key: 'device',
      width: 260,
      render: (_, record) => (
        <div>
          <div className="cell-title">{record.name}</div>
          <div className="cell-sub mono cell-ellipsis">{record.fingerprint || 'без fingerprint'}</div>
        </div>
      ),
    },
    {
      title: 'Тип',
      dataIndex: 'type',
      key: 'type',
      width: 110,
      render: (value: DeviceType) => <Tag color={value === 'tv' ? 'geekblue' : value === 'phone' ? 'cyan' : 'default'}>{deviceTypeLabels[value]}</Tag>,
    },
    {
      title: 'Владелец',
      key: 'user',
      width: 250,
      render: (_, record) =>
        record.user ? (
          <div>
            <div className="cell-title">{record.user.nickname}</div>
            <div className="cell-sub">{record.user.email}</div>
          </div>
        ) : (
          <Tag color="gold">Не привязано</Tag>
        ),
    },
    {
      title: 'Last seen',
      dataIndex: 'lastSeenAt',
      key: 'lastSeenAt',
      width: 170,
      render: (value: string) => <span className="muted">{formatDateTime(value)}</span>,
    },
    {
      title: 'Создано',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 170,
      render: (value: string) => <span className="muted">{formatDateTime(value)}</span>,
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 130,
      fixed: 'right',
      render: (_, record) => (
        <Popconfirm
          title="Удалить устройство?"
          description="Сессии и события сохранятся, но ссылка на устройство будет обнулена. Коды сопряжения устройства также удалятся."
          okText="Удалить"
          cancelText="Отмена"
          okButtonProps={{ danger: true }}
          onConfirm={() => removeMutation.mutate(record.id)}
        >
          <Button size="small" danger loading={removeMutation.isPending && removeMutation.variables === record.id}>
            Удалить
          </Button>
        </Popconfirm>
      ),
    },
  ];

  return (
    <>
      {query.isError && <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />}
      <div className="filter-bar">
        <Input.Search
          allowClear
          prefix={<SearchOutlined className="muted" />}
          placeholder="Имя, fingerprint или email владельца"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          onSearch={(value) => {
            setQ(value.trim());
            setPage(1);
          }}
          style={{ maxWidth: 340 }}
        />
        <Select<DeviceType>
          allowClear
          placeholder="Все типы"
          options={DEVICE_TYPE_OPTIONS}
          value={type}
          style={{ width: 170 }}
          onChange={(value) => {
            setType(value);
            setPage(1);
          }}
        />
        <span style={{ flex: 1 }} />
        <Button icon={<ReloadOutlined />} loading={query.isFetching} onClick={() => void query.refetch()}>
          Обновить
        </Button>
      </div>
      <Table<Device>
        className="card-table"
        rowKey="id"
        columns={columns}
        dataSource={query.data?.items ?? []}
        loading={query.isLoading}
        scroll={{ x: 1050 }}
        pagination={{
          current: page,
          pageSize: limit,
          total: query.data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50],
          showTotal: (total) => `Всего устройств: ${total}`,
          onChange: (nextPage, nextLimit) => {
            setPage(nextPage);
            setLimit(nextLimit);
          },
        }}
      />
    </>
  );
};

const LinkCodesTab = () => {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const query = useQuery<Paginated<LinkCode>>({
    queryKey: ['admin-link-codes', { q, status, page, limit }],
    queryFn: () =>
      api.get<Paginated<LinkCode>>('/admin/link-codes', {
        params: { q: q || undefined, status, page, limit },
      }),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => api.delete<{ cancelled: boolean }>(`/admin/link-codes/${id}`),
    onSuccess: (result) => {
      message.success(result.cancelled ? 'Код отменён' : 'Код уже неактивен — отменять нечего');
      void queryClient.invalidateQueries({ queryKey: ['admin-link-codes'] });
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось отменить код')),
  });

  const columns: TableProps<LinkCode>['columns'] = [
    {
      title: 'Код',
      dataIndex: 'code',
      key: 'code',
      width: 100,
      render: (value: string) => (
        <Typography.Text code copyable style={{ fontSize: 15, letterSpacing: '0.12em' }}>
          {value}
        </Typography.Text>
      ),
    },
    {
      title: 'Статус',
      dataIndex: 'status',
      key: 'status',
      width: 150,
      render: (value: string) => {
        const meta = linkStatusMeta[value] ?? { label: value, color: 'default' };
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
    {
      title: 'Устройство',
      key: 'device',
      width: 200,
      render: (_, record) => (
        <div>
          <div className="cell-title">{record.device.name}</div>
          <div className="cell-sub">{deviceTypeLabels[record.device.type] ?? record.device.type}</div>
        </div>
      ),
    },
    {
      title: 'Пользователь',
      key: 'user',
      width: 240,
      render: (_, record) =>
        record.user ? (
          <div>
            <div className="cell-title">{record.user.nickname}</div>
            <div className="cell-sub">{record.user.email}</div>
          </div>
        ) : (
          <span className="faint">ожидает подтверждения</span>
        ),
    },
    {
      title: 'Истекает',
      dataIndex: 'expiresAt',
      key: 'expiresAt',
      width: 170,
      render: (value: string) => <span className="muted">{formatDateTime(value)}</span>,
    },
    {
      title: 'Создан',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 170,
      render: (value: string) => <span className="muted">{formatDateTime(value)}</span>,
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 120,
      fixed: 'right',
      render: (_, record) =>
        record.status === 'pending' || record.status === 'confirmed' ? (
          <Popconfirm
            title="Отменить код?"
            description="ТВ больше не сможет получить токен по этому коду."
            okText="Отменить"
            cancelText="Не отменять"
            okButtonProps={{ danger: true }}
            onConfirm={() => cancelMutation.mutate(record.id)}
          >
            <Button size="small" danger loading={cancelMutation.isPending && cancelMutation.variables === record.id}>
              Отменить
            </Button>
          </Popconfirm>
        ) : (
          <span className="faint">—</span>
        ),
    },
  ];

  return (
    <>
      {query.isError && <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />}
      <div className="filter-bar">
        <Input.Search
          allowClear
          prefix={<SearchOutlined className="muted" />}
          placeholder="Код, имя устройства или email"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          onSearch={(value) => {
            setQ(value.trim());
            setPage(1);
          }}
          style={{ maxWidth: 340 }}
        />
        <Select<string>
          allowClear
          placeholder="Все статусы"
          options={LINK_STATUS_OPTIONS}
          value={status}
          style={{ width: 180 }}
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
      <Table<LinkCode>
        className="card-table"
        rowKey="id"
        columns={columns}
        dataSource={query.data?.items ?? []}
        loading={query.isLoading}
        scroll={{ x: 1100 }}
        pagination={{
          current: page,
          pageSize: limit,
          total: query.data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50],
          showTotal: (total) => `Всего кодов: ${total}`,
          onChange: (nextPage, nextLimit) => {
            setPage(nextPage);
            setLimit(nextLimit);
          },
        }}
      />
    </>
  );
};

export const DevicesPage = () => {
  const { user } = useAuth();

  if (user?.role !== 'admin') {
    return (
      <Result
        status="403"
        title="Доступ только для администратора"
        subTitle="Устройства и коды сопряжения доступны только роли admin."
      />
    );
  }

  return (
    <>
      <PageHead
        kicker="Администрирование"
        title="Устройства и сопряжение"
        description="Телевизоры, телефоны и веб-клиенты пользователей. Непривязанные ТВ появляются здесь после POST /link/request и ждут подтверждения кодом с телефона."
      />
      <Tabs
        items={[
          { key: 'devices', label: 'Устройства', children: <DevicesTab /> },
          { key: 'codes', label: 'Коды сопряжения', children: <LinkCodesTab /> },
        ]}
      />
    </>
  );
};

