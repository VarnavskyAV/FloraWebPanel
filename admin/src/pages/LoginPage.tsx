import {
  ApiOutlined,
  CloudUploadOutlined,
  LockOutlined,
  MailOutlined,
  SafetyCertificateOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { Alert, App, Badge, Button, Form, Input } from 'antd';
import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';

interface LoginValues {
  email: string;
  password: string;
}

const HERO_POINTS = [
  {
    icon: <CloudUploadOutlined />,
    title: 'Импорт без потерь',
    text: 'RAW JSON сохраняется целиком, нормализация идёт по конфигу FILM_FIELD_MAP.',
  },
  {
    icon: <ThunderboltOutlined />,
    title: 'Ручные правки защищены',
    text: 'fieldOverrides не дают resync затереть то, что администратор изменил вручную.',
  },
  {
    icon: <SafetyCertificateOutlined />,
    title: 'Один API для всех',
    text: 'Панель, ТВ и телефон работают с одними и теми же эндпоинтами.',
  },
];

export const LoginPage = () => {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { message } = App.useApp();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user) {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from && from !== '/login' ? from : '/dashboard'} replace />;
  }

  const handleSubmit = async (values: LoginValues) => {
    setSubmitting(true);
    setError(null);
    try {
      await login(values.email.trim(), values.password);
      message.success('Добро пожаловать в Flora Admin');
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from !== '/login' ? from : '/dashboard', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Не удалось войти'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <section className="login-hero">
        <div className="brand">
          <div className="brand-mark">F</div>
          <div className="brand-text">
            <span className="brand-name">Flora</span>
            <span className="brand-sub">Admin Panel</span>
          </div>
        </div>

        <div className="login-hero-copy">
          <span className="login-badge">
            <Badge status="processing" color="#3ddc97" />
            API-first · один backend для всех клиентов
          </span>
          <h1>
            Каталог, подборки
            <br />
            и метрики <span>в одном окне.</span>
          </h1>
          <p>
            Панель администратора — это ещё один клиент Flora API. Здесь управляют фильмами,
            ресурсами для просмотра, подборками, пользователями и метриками без отдельного бэкенда.
          </p>
        </div>

        <div className="login-points">
          {HERO_POINTS.map((point) => (
            <div className="login-point" key={point.title}>
              <span className="login-point-icon">{point.icon}</span>
              <div>
                <strong>{point.title}</strong>
                <span>{point.text}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="login-foot">
          <span>Flora Admin v1.0</span>
          <a href="/api/docs" target="_blank" rel="noreferrer">
            <ApiOutlined /> Swagger UI
          </a>
        </div>
      </section>

      <section className="login-form-side">
        <div className="login-card">
          <div className="login-card-head">
            <h2>Вход в панель</h2>
            <p>Используйте учётную запись администратора или модератора Flora.</p>
          </div>

          {error && (
            <Alert
              type="error"
              showIcon
              message="Не удалось войти"
              description={error}
              closable
              onClose={() => setError(null)}
            />
          )}

          <Form<LoginValues> layout="vertical" size="large" onFinish={handleSubmit} requiredMark={false}>
            <Form.Item
              label="Email"
              name="email"
              rules={[
                { required: true, message: 'Укажите email' },
                { type: 'email', message: 'Проверьте формат email' },
              ]}
            >
              <Input
                prefix={<MailOutlined className="muted" />}
                placeholder="admin@example.com"
                autoComplete="username"
                autoFocus
              />
            </Form.Item>
            <Form.Item
              label="Пароль"
              name="password"
              rules={[{ required: true, message: 'Укажите пароль' }]}
            >
              <Input.Password
                prefix={<LockOutlined className="muted" />}
                placeholder="••••••••••••"
                autoComplete="current-password"
              />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={submitting} style={{ marginTop: 6 }}>
              Войти
            </Button>
          </Form>

          <div className="login-security">
            <SafetyCertificateOutlined />
            <span>
              Доступ выдаётся только персоналу. Пароль передаётся по HTTPS, refresh-токен ротируется
              при каждом обновлении сессии.
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};

