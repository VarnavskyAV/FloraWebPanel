import {
  ApiOutlined,
  CloudServerOutlined,
  DatabaseOutlined,
  LogoutOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import {
  App,
  Avatar,
  Button,
  Card,
  Descriptions,
  Skeleton,
  Space,
  Tag,
  Typography,
} from 'antd';
import { useNavigate } from 'react-router-dom';
import { api, API_BASE, errorMessage } from '../api/client';
import type { SystemInfo } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { ErrorPanel, PageHead } from '../components/ui';
import {
  formatBytes,
  formatDateTime,
  roleColor,
  roleLabel,
} from '../utils/format';

export const SettingsPage = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { message } = App.useApp();

  const infoQuery = useQuery<SystemInfo>({
    queryKey: ['system-info'],
    queryFn: () => api.get<SystemInfo>('/admin/system/info'),
  });

  const handleLogout = async () => {
    await logout();
    message.success('Вы вышли из панели');
    navigate('/login', { replace: true });
  };

  const info = infoQuery.data;

  return (
    <>
      <PageHead
        kicker="Система"
        title="Настройки"
        description="Учётная запись администратора и безопасная сводка конфигурации API. Секреты, строки подключения и пароли здесь не показываются."
      />

      <div className="content-narrow">
        <Card
          className="section-card"
          title="Учётная запись"
          style={{ marginBottom: 16 }}
          extra={
            <Button danger icon={<LogoutOutlined />} onClick={() => void handleLogout()}>
              Выйти из панели
            </Button>
          }
        >
          {user ? (
            <div className="poster-cell" style={{ alignItems: 'flex-start', marginBottom: 18 }}>
              <Avatar
                size={64}
                src={user.avatarUri || undefined}
                icon={<UserOutlined />}
                style={{
                  background: 'linear-gradient(135deg, #3ddc97, #1f8f86)',
                  color: '#04110d',
                  fontWeight: 750,
                  flex: '0 0 64px',
                  fontSize: 24,
                }}
              >
                {(user.nickname || user.email).slice(0, 1).toUpperCase()}
              </Avatar>
              <div style={{ minWidth: 0 }}>
                <Typography.Title level={4} style={{ margin: 0 }}>
                  {user.nickname}
                </Typography.Title>
                <div className="muted">{user.email}</div>
                <Space size={6} style={{ marginTop: 8 }}>
                  <Tag color={roleColor[user.role]}>{roleLabel[user.role]}</Tag>
                  <Tag color="green">Активен</Tag>
                </Space>
              </div>
            </div>
          ) : null}
          <Descriptions
            column={{ xs: 1, md: 2 }}
            size="small"
            styles={{ label: { color: '#91aaa2' } }}
            items={[
              { key: 'id', label: 'ID пользователя', children: <span className="mono">{user?.id ?? '—'}</span> },
              { key: 'last', label: 'Последний вход', children: formatDateTime(user?.lastLoginAt) },
              { key: 'created', label: 'Аккаунт создан', children: formatDateTime(user?.createdAt) },
              { key: 'docs', label: 'Документация API', children: <a href="/api/docs" target="_blank" rel="noreferrer">/api/docs</a> },
            ]}
          />
        </Card>

        {infoQuery.isError && (
          <ErrorPanel error={infoQuery.error} onRetry={() => void infoQuery.refetch()} />
        )}

        <Card
          className="section-card"
          title={
            <Space>
              <CloudServerOutlined />
              Сервер и API
            </Space>
          }
          style={{ marginBottom: 16 }}
        >
          {infoQuery.isLoading ? (
            <Skeleton active paragraph={{ rows: 6 }} />
          ) : info ? (
            <Descriptions
              column={1}
              size="small"
              styles={{ label: { color: '#91aaa2', width: 220 }, content: { color: '#e8f4ef' } }}
              items={[
                {
                  key: 'version',
                  label: 'Версия backend',
                  children: (
                    <Space>
                      <span>{info.version}</span>
                      <Tag color={info.environment === 'production' ? 'green' : 'gold'}>{info.environment}</Tag>
                    </Space>
                  ),
                },
                { key: 'time', label: 'Время сервера (UTC)', children: formatDateTime(info.serverTime) },
                {
                  key: 'public',
                  label: 'Публичный адрес',
                  children: <Typography.Text copyable className="mono">{info.publicUrl}</Typography.Text>,
                },
                {
                  key: 'api',
                  label: 'API base URL',
                  children: <Typography.Text copyable className="mono">{info.apiBaseUrl}</Typography.Text>,
                },
                {
                  key: 'admin',
                  label: 'Панель администратора',
                  children: <Typography.Text copyable className="mono">{info.adminUrl}</Typography.Text>,
                },
                {
                  key: 'frontbase',
                  label: 'Base URL, используемый SPA',
                  children: <Typography.Text copyable className="mono">{API_BASE}</Typography.Text>,
                },
                {
                  key: 'docs',
                  label: 'Swagger UI',
                  children: (
                    <Space wrap>
                      <a href={info.docs.url} target="_blank" rel="noreferrer">
                        {info.docs.url}
                      </a>
                      <Tag color={info.docs.enabled ? 'green' : 'default'}>
                        {info.docs.enabled ? 'включён' : 'выключен'}
                      </Tag>
                      {info.docs.enabled && (
                        <Tag color={info.docs.basicAuth ? 'gold' : 'default'}>
                          {info.docs.basicAuth ? 'Basic Auth' : 'без Basic Auth'}
                        </Tag>
                      )}
                    </Space>
                  ),
                },
                {
                  key: 'storage',
                  label: 'Публичный S3/MinIO bucket',
                  children: (
                    <span>
                      <span className="mono">{info.links.minioPublicBucket}</span>
                      <div className="cell-sub mono">{info.links.publicStorageBaseUrl}</div>
                    </span>
                  ),
                },
                {
                  key: 'backup',
                  label: 'Бэкапы PostgreSQL',
                  children: (
                    <span>
                      приватный bucket <span className="mono">{info.links.backupBucket}</span>; загрузка по cron
                      через <span className="mono">infra/scripts/backup-postgres.sh</span>
                    </span>
                  ),
                },
              ]}
            />
          ) : null}
        </Card>

        <Card
          className="section-card"
          title={
            <Space>
              <DatabaseOutlined />
              Лимиты и источник фильмов
            </Space>
          }
          style={{ marginBottom: 16 }}
        >
          {info && (
            <Descriptions
              column={1}
              size="small"
              styles={{ label: { color: '#91aaa2', width: 220 } }}
              items={[
                {
                  key: 'upload',
                  label: 'Максимальный размер изображения',
                  children: `${formatBytes(info.limits.uploadMaxBytes)} (JPEG, PNG, WebP, GIF)`,
                },
                { key: 'import', label: 'Фильмов в одном импорте', children: `${info.limits.importMaxItems} строк` },
                { key: 'events', label: 'Событий в одном батче', children: `${info.limits.eventMaxBatch} событий` },
                {
                  key: 'source',
                  label: 'Версия источника по умолчанию',
                  children: <span className="mono">{info.filmSourceVersion}</span>,
                },
              ]}
            />
          )}
        </Card>

        <Card
          className="section-card"
          title={
            <Space>
              <SafetyCertificateOutlined />
              Безопасность сессии
            </Space>
          }
        >
          <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
            Панель хранит JWT access и refresh-токены в <span className="mono">localStorage</span> этого
            браузера. Access-токен короткоживущий, refresh ротируется при каждом обновлении, а повторное
            использование старого refresh-токена отзывает всю цепочку. При выходе refresh-токен отзывается
            на сервере.
          </Typography.Paragraph>
          <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
            Не открывайте панель на чужих устройствах и не пересылайте токены. Для автоматизации используйте
            отдельный аккаунт и Swagger UI / API.
          </Typography.Paragraph>
        </Card>
      </div>
    </>
  );
};
