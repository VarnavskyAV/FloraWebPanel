import { useMutation, useQueryClient } from '@tanstack/react-query';
import { App, Input, Modal, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '../api/client';

export interface BlockableFilm {
  id: string;
  nameRu?: string | null;
  nameEn?: string | null;
  kinopoiskId: number | string;
  isBlocked: boolean;
}

/**
 * Один модал на блокировку и разблокировку.
 * Причина уходит в films.blocked_reason и в audit-log; для разблокировки причина не запрашивается.
 */
export const BlockFilmModal = ({
  film,
  onClose,
}: {
  film: BlockableFilm | null;
  onClose: () => void;
}) => {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const unblocking = Boolean(film?.isBlocked);

  useEffect(() => {
    setReason(film?.isBlocked ? '' : '');
  }, [film]);

  const mutation = useMutation({
    mutationFn: ({ id, isBlocked, blockReason }: { id: string; isBlocked: boolean; blockReason?: string }) =>
      api.post(`/admin/films/${id}/block`, { isBlocked, reason: blockReason }),
    onSuccess: (_, variables) => {
      message.success(variables.isBlocked ? 'Фильм заблокирован' : 'Фильм разблокирован');
      void queryClient.invalidateQueries({ queryKey: ['admin-films'] });
      void queryClient.invalidateQueries({ queryKey: ['film'] });
      void queryClient.invalidateQueries({ queryKey: ['metrics-overview'] });
      onClose();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось изменить блокировку')),
  });

  const title = film?.nameRu || film?.nameEn || (film ? `KP ${film.kinopoiskId}` : '');

  return (
    <Modal
      open={Boolean(film)}
      title={unblocking ? 'Разблокировать фильм?' : 'Заблокировать фильм?'}
      okText={unblocking ? 'Разблокировать' : 'Заблокировать'}
      cancelText="Отмена"
      okButtonProps={{ danger: !unblocking, loading: mutation.isPending }}
      onCancel={onClose}
      onOk={() => {
        if (film) {
          mutation.mutate({
            id: film.id,
            isBlocked: !unblocking,
            blockReason: unblocking ? undefined : reason.trim() || undefined,
          });
        }
      }}
      destroyOnHidden
    >
      <Typography.Paragraph type="secondary">
        <strong style={{ color: '#e8f4ef' }}>{title}</strong>
      </Typography.Paragraph>
      {unblocking ? (
        <Typography.Paragraph type="secondary">
          Фильм снова появится в публичном каталоге, подборках и результатах поиска. Запись в
          content_blocklist, если она есть, не удаляется — проверьте раздел «Модерация».
        </Typography.Paragraph>
      ) : (
        <>
          <Typography.Paragraph type="secondary">
            Фильм исчезнет из публичного каталога и подборок. История, избранное и resume-точки
            пользователей сохранятся.
          </Typography.Paragraph>
          <Input.TextArea
            rows={3}
            maxLength={500}
            showCount
            placeholder="Причина блокировки (необязательно, до 500 символов)"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </>
      )}
    </Modal>
  );
};
