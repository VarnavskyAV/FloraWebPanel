import { ReloadOutlined, VideoCameraOutlined } from '@ant-design/icons';
import { Alert, Button, Tag, Tooltip, Typography } from 'antd';
import { useEffect, useState, type ReactNode } from 'react';
import type { FilmSource } from '../api/types';
import { sourceColor, sourceLabel } from '../utils/format';

export const PageHead = ({
  kicker,
  title,
  description,
  actions,
}: {
  kicker?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) => (
  <div className="page-head">
    <div className="page-head-main">
      {kicker && <div className="page-kicker">{kicker}</div>}
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </div>
    {actions && <div className="page-actions">{actions}</div>}
  </div>
);

export const FilmCover = ({
  url,
  name,
  size = 'row',
}: {
  url?: string | null;
  name?: string | null;
  size?: 'table' | 'row' | 'hero' | 'thumb';
}) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);

  return (
    <div className={`cover cover--${size}`} aria-hidden={!url}>
      {url && !failed ? (
        <img src={url} alt={name ? `Постер: ${name}` : 'Постер'} loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <VideoCameraOutlined />
      )}
    </div>
  );
};

const SOURCE_HINT: Record<FilmSource, string> = {
  kinopoisk: 'Нормализованные поля заполнены из Кинопоиска; ручных переопределений нет.',
  mixed: 'Часть полей изменена вручную и защищена от resync (fieldOverrides).',
  manual: 'Карточка полностью защищена от resync: source=manual.',
};

export const SourceTag = ({ source }: { source: FilmSource }) => (
  <Tooltip title={SOURCE_HINT[source]}>
    <Tag color={sourceColor[source]} style={{ marginInlineEnd: 0 }}>
      {sourceLabel[source]}
    </Tag>
  </Tooltip>
);

export const ErrorPanel = ({
  error,
  onRetry,
  title = 'Не удалось загрузить данные',
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) => {
  const text =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message)
      : 'Проверьте соединение с API и повторите попытку.';
  return (
    <Alert
      type="error"
      showIcon
      message={title}
      description={<Typography.Text type="secondary">{text}</Typography.Text>}
      action={
        onRetry ? (
          <Button size="small" icon={<ReloadOutlined />} onClick={onRetry}>
            Повторить
          </Button>
        ) : undefined
      }
      style={{ marginBottom: 16 }}
    />
  );
};

