import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Modal, Typography } from 'antd';
import { api, errorMessage } from '../../api/client';
import type { ResetUserResult, User } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { formatNumber } from '../../utils/format';

export const UserResetModal = ({
  target,
  onClose,
}: {
  target: User | null;
  onClose: () => void;
}) => {
  const { message } = App.useApp();
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const self = Boolean(target && target.id === currentUser?.id);

  const mutation = useMutation({
    mutationFn: (id: string) =>
      api.post<ResetUserResult>(`/admin/users/${id}/reset`, {
        confirm: 'RESET',
      }),
    onSuccess: (_, id) => {
      message.success('Данные пользователя очищены');
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({
        queryKey: ['user-detail', id],
      });
      void queryClient.invalidateQueries({ queryKey: ['admin-devices'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-link-codes'] });
      void queryClient.invalidateQueries({ queryKey: ['metrics-overview'] });
      onClose();
    },
    onError: (error) =>
      message.error(errorMessage(error, 'Не удалось очистить данные')),
  });

  const counts = target?.counts;

  return (
    <Modal
      open={Boolean(target)}
      width={580}
      title={target ? `Очистить данные: ${target.nickname}?` : 'Очистить данные'}
      okText="Очистить данные"
      cancelText="Отмена"
      okButtonProps={{
        danger: true,
        loading: mutation.isPending,
        disabled: self,
      }}
      cancelButtonProps={{ disabled: mutation.isPending }}
      maskClosable={!mutation.isPending}
      onCancel={() => {
        if (!mutation.isPending) onClose();
      }}
      onOk={() => {
        if (target && !self) mutation.mutate(target.id);
      }}
      destroyOnHidden
    >
      {target && (
        <>
          <Typography.Paragraph>
            Пользователь: <Typography.Text strong>{target.nickname}</Typography.Text>{' '}
            <Typography.Text type="secondary">({target.email})</Typography.Text>
          </Typography.Paragraph>

          {self ? (
            <Alert
              type="error"
              showIcon
              message="Нельзя очистить данные собственной учётной записи"
              description="Войдите под другим администратором, чтобы выполнить это действие."
              style={{ marginBottom: 16 }}
            />
          ) : (
            <Alert
              type="error"
              showIcon
              message="Действие необратимо"
              description="Будут безвозвратно удалены все данные активности пользователя. Восстановить их из админки нельзя."
              style={{ marginBottom: 16 }}
            />
          )}

          <Alert
            type="warning"
            showIcon
            message="Сам аккаунт не удаляется"
            description="Email, пароль, никнейм, аватар, роль и статус сохранятся. Пользователь сможет войти снова, но начнёт с пустым профилем."
            style={{ marginBottom: 16 }}
          />

          <Typography.Title level={5} style={{ marginTop: 0 }}>
            Что будет очищено
          </Typography.Title>
          <Typography.Paragraph style={{ marginBottom: 8 }}>
            <ul style={{ paddingInlineStart: 20, margin: 0 }}>
              <li>
                События активности{counts ? ` — ${formatNumber(counts.activityEvents)}` : ''}
              </li>
              <li>Сессии{counts ? ` — ${formatNumber(counts.sessions)}` : ''}</li>
              <li>Избранное{counts ? ` — ${formatNumber(counts.favorites)}` : ''}</li>
              <li>
                История просмотров
                {counts ? ` — ${formatNumber(counts.watchHistory)}` : ''}
              </li>
              <li>
                Точки продолжения
                {counts ? ` — ${formatNumber(counts.resumePoints)}` : ''}
              </li>
              <li>История поиска, onboarding, настройки и оформление</li>
              <li>Устройства и коды сопряжения</li>
              <li>Все refresh-токены и активные сессии (включая WebSocket)</li>
              <li>Привязка к профилю клиента и даты активности</li>
            </ul>
          </Typography.Paragraph>
          <div className="field-hint">
            Отображаемые счётчики активности также будут сброшены в ноль.
          </div>
        </>
      )}
    </Modal>
  );
};
