import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Col,
  DatePicker,
  Divider,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Skeleton,
  Tooltip,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect } from 'react';
import { api, errorMessage } from '../../api/client';
import type {
  ActivityCounts,
  UpdateUserPayload,
  User,
} from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { ErrorPanel } from '../ui';

const EMPTY_COUNTS: ActivityCounts = {
  activityEvents: 0,
  sessions: 0,
  favorites: 0,
  watchHistory: 0,
  resumePoints: 0,
};

const COUNTER_FIELDS: Array<{ key: keyof ActivityCounts; label: string }> = [
  { key: 'activityEvents', label: 'События' },
  { key: 'sessions', label: 'Сессии' },
  { key: 'favorites', label: 'Избранное' },
  { key: 'watchHistory', label: 'История просмотров' },
  { key: 'resumePoints', label: 'Точки продолжения' },
];

interface EditFormValues {
  nickname: string;
  email: string;
  avatarUri?: string;
  profileId?: string;
  lastLoginAt: Dayjs | null;
  profileLastLoginAt: Dayjs | null;
  profileCreatedAt: Dayjs | null;
  counts: ActivityCounts;
}

const toDayjs = (value?: string | null): Dayjs | null =>
  value ? dayjs(value) : null;

const toFormValues = (user: User): EditFormValues => ({
  nickname: user.nickname,
  email: user.email,
  avatarUri: user.avatarUri ?? '',
  profileId: user.profileId ?? '',
  lastLoginAt: toDayjs(user.lastLoginAt),
  profileLastLoginAt: toDayjs(user.profileLastLoginAt),
  profileCreatedAt: toDayjs(user.profileCreatedAt),
  counts: user.counts ?? EMPTY_COUNTS,
});

const sameInstant = (
  value: Dayjs | null | undefined,
  original?: string | null,
): boolean => {
  const left = value ? value.valueOf() : null;
  const right = original ? dayjs(original).valueOf() : null;
  return left === right;
};

const buildPayload = (values: EditFormValues, user: User): UpdateUserPayload => {
  const payload: UpdateUserPayload = {};

  const nickname = values.nickname.trim();
  if (nickname !== user.nickname) payload.nickname = nickname;

  const email = values.email.trim().toLowerCase();
  if (email !== user.email) payload.email = email;

  const avatarUri = values.avatarUri?.trim() || null;
  if (avatarUri !== (user.avatarUri ?? null)) payload.avatarUri = avatarUri;

  const profileId = values.profileId?.trim() || null;
  if (profileId !== (user.profileId ?? null)) payload.profileId = profileId;

  if (!sameInstant(values.lastLoginAt, user.lastLoginAt)) {
    payload.lastLoginAt = values.lastLoginAt?.toISOString() ?? null;
  }
  if (!sameInstant(values.profileLastLoginAt, user.profileLastLoginAt)) {
    payload.profileLastLoginAt =
      values.profileLastLoginAt?.toISOString() ?? null;
  }
  if (!sameInstant(values.profileCreatedAt, user.profileCreatedAt)) {
    payload.profileCreatedAt = values.profileCreatedAt?.toISOString() ?? null;
  }

  const initialCounts = user.counts ?? EMPTY_COUNTS;
  const counts: Partial<ActivityCounts> = {};
  for (const { key } of COUNTER_FIELDS) {
    if (values.counts[key] !== initialCounts[key]) {
      counts[key] = values.counts[key];
    }
  }
  if (Object.keys(counts).length > 0) payload.counts = counts;

  return payload;
};

export const UserEditModal = ({
  open,
  user,
  loading,
  error,
  onRetry,
  onClose,
  onRequestReset,
}: {
  open: boolean;
  user: User | null;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  onClose: () => void;
  onRequestReset: (user: User) => void;
}) => {
  const [form] = Form.useForm<EditFormValues>();
  const { message } = App.useApp();
  const { user: currentUser, refreshUser } = useAuth();
  const queryClient = useQueryClient();
  const self = Boolean(user && user.id === currentUser?.id);

  useEffect(() => {
    if (open && user) form.setFieldsValue(toFormValues(user));
  }, [open, user, form]);

  const mutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateUserPayload }) =>
      api.patch<User>(`/admin/users/${id}`, payload),
    onSuccess: async (_, variables) => {
      message.success('Данные пользователя сохранены');
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({
        queryKey: ['user-detail', variables.id],
      });
      if (variables.id === currentUser?.id) {
        await refreshUser().catch(() => undefined);
      }
      onClose();
    },
    onError: (submitError) =>
      message.error(errorMessage(submitError, 'Не удалось сохранить изменения')),
  });

  const close = () => {
    mutation.reset();
    onClose();
  };

  const submit = async (values: EditFormValues) => {
    if (!user) return;
    const payload = buildPayload(values, user);
    if (Object.keys(payload).length === 0) {
      message.info('Изменений нет');
      close();
      return;
    }
    mutation.mutate({ id: user.id, payload });
  };

  return (
    <Modal
      open={open}
      width={760}
      title={user ? `Редактировать: ${user.nickname}` : 'Редактировать пользователя'}
      okText="Сохранить"
      cancelText="Отмена"
      okButtonProps={{ loading: mutation.isPending, disabled: !user }}
      cancelButtonProps={{ disabled: mutation.isPending }}
      maskClosable={!mutation.isPending}
      onOk={() => form.submit()}
      onCancel={() => {
        if (!mutation.isPending) close();
      }}
      destroyOnHidden
    >
      {loading ? (
        <Skeleton active paragraph={{ rows: 10 }} />
      ) : error ? (
        <ErrorPanel error={error} onRetry={onRetry} />
      ) : user ? (
        <Form<EditFormValues>
          form={form}
          layout="vertical"
          initialValues={toFormValues(user)}
          onFinish={(values) => void submit(values)}
          disabled={mutation.isPending}
          requiredMark={false}
        >
          <div className="tab-section-title">Учётная запись</div>
          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item
                name="nickname"
                label="Никнейм"
                rules={[
                  { required: true, message: 'Укажите никнейм' },
                  {
                    validator: (_, value: string | undefined) =>
                      value?.trim()
                        ? Promise.resolve()
                        : Promise.reject(new Error('Никнейм не может быть пустым')),
                  },
                ]}
              >
                <Input maxLength={100} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                name="email"
                label="Email"
                rules={[
                  { required: true, message: 'Укажите email' },
                  { type: 'email', message: 'Некорректный email' },
                ]}
              >
                <Input maxLength={320} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item
                name="profileId"
                label="ID профиля клиента"
                tooltip="Идентификатор профиля flora.profile v2. Можно очистить."
              >
                <Input maxLength={128} allowClear placeholder="Не задан" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                name="avatarUri"
                label="Ссылка на аватар"
                tooltip="Если очистить поле, аватар будет сброшен."
              >
                <Input maxLength={2048} allowClear placeholder="https://…" />
              </Form.Item>
            </Col>
          </Row>

          <div className="tab-section-title">Поля активности</div>
          <Row gutter={16}>
            <Col xs={24} md={8}>
              <Form.Item name="lastLoginAt" label="Последний вход">
                <DatePicker
                  showTime={{ format: 'HH:mm' }}
                  format="DD.MM.YYYY HH:mm"
                  style={{ width: '100%' }}
                  placeholder="Не задано"
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item
                name="profileLastLoginAt"
                label="Последний вход в профиле"
                tooltip="Значение profileLastLoginAt из flora.profile."
              >
                <DatePicker
                  showTime={{ format: 'HH:mm' }}
                  format="DD.MM.YYYY HH:mm"
                  style={{ width: '100%' }}
                  placeholder="Не задано"
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item
                name="profileCreatedAt"
                label="Создан в профиле"
                tooltip="Значение createdAt из flora.profile."
              >
                <DatePicker
                  showTime={{ format: 'HH:mm' }}
                  format="DD.MM.YYYY HH:mm"
                  style={{ width: '100%' }}
                  placeholder="Не задано"
                />
              </Form.Item>
            </Col>
          </Row>

          <div className="tab-section-title">Счётчики активности</div>
          <Row gutter={[12, 0]}>
            {COUNTER_FIELDS.map(({ key, label }) => (
              <Col xs={12} md={8} key={key}>
                <Form.Item
                  name={['counts', key]}
                  label={label}
                  rules={[
                    { required: true, message: 'Укажите значение' },
                    {
                      type: 'number',
                      min: 0,
                      max: 1_000_000_000,
                      message: 'Целое число от 0 до 1 000 000 000',
                    },
                  ]}
                >
                  <InputNumber
                    min={0}
                    max={1_000_000_000}
                    precision={0}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
              </Col>
            ))}
          </Row>
          <Alert
            type="info"
            showIcon
            message="Ручная корректировка счётчиков"
            description="Меняются только отображаемые значения в админке: реальные события, история и аналитика не затрагиваются. Новые события продолжат увеличивать счётчики. Чтобы обнулить данные пользователя, используйте «Очистить данные»."
            style={{ marginBottom: 8 }}
          />

          <Divider style={{ margin: '18px 0 12px' }} />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ minWidth: 220, flex: 1 }}>
              <Typography.Text strong>Очистка данных</Typography.Text>
              <div className="field-hint">
                Активность, история, избранное, устройства и сессии пользователя
                будут удалены. Сам аккаунт сохранится.
              </div>
            </div>
            <Tooltip
              title={
                self
                  ? 'Нельзя очистить данные собственной учётной записи'
                  : undefined
              }
            >
              <span>
                <Button danger disabled={self} onClick={() => onRequestReset(user)}>
                  Очистить данные…
                </Button>
              </span>
            </Tooltip>
          </div>
        </Form>
      ) : null}
    </Modal>
  );
};
