import {
  ApiOutlined,
  AppstoreOutlined,
  BarChartOutlined,
  CloudDownloadOutlined,
  CloudUploadOutlined,
  DashboardOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  MobileOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons';
import { App, Avatar, Button, Layout, Menu, Tag, Tooltip, type MenuProps } from 'antd';
import { useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { roleColor, roleLabel } from '../utils/format';

const { Sider, Header, Content } = Layout;

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Дашборд',
  '/films': 'Фильмы',
  '/films/import': 'Импорт фильмов',
  '/kinopoisk': 'Kinopoisk',
  '/alloha': 'Alloha',
  '/collections': 'Подборки',
  '/users': 'Пользователи',
  '/devices': 'Устройства и сопряжение',
  '/moderation': 'Модерация',
  '/analytics': 'Аналитика',
  '/settings': 'Настройки',
};

export const AppLayout = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { message } = App.useApp();
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 900);
  const [loggingOut, setLoggingOut] = useState(false);

  const selectedKey = useMemo(() => {
    if (location.pathname.startsWith('/films/import')) return '/films/import';
    if (location.pathname.startsWith('/films')) return '/films';
    const section = location.pathname.split('/')[1];
    return section ? `/${section}` : '/dashboard';
  }, [location.pathname]);

  const menuItems = useMemo<MenuProps['items']>(() => {
    const isAdmin = user?.role === 'admin';
    return [
      { key: '/dashboard', icon: <DashboardOutlined />, label: 'Дашборд' },
      {
        type: 'group',
        label: 'Контент',
        children: [
          { key: '/films', icon: <VideoCameraOutlined />, label: 'Фильмы' },
          { key: '/films/import', icon: <CloudUploadOutlined />, label: 'Импорт фильмов' },
          { key: '/kinopoisk', icon: <CloudDownloadOutlined />, label: 'Kinopoisk' },
          { key: '/alloha', icon: <ThunderboltOutlined />, label: 'Alloha' },
          { key: '/collections', icon: <AppstoreOutlined />, label: 'Подборки' },
          { key: '/moderation', icon: <SafetyCertificateOutlined />, label: 'Модерация' },
        ],
      },
      ...(isAdmin
        ? [
            {
              type: 'group' as const,
              label: 'Администрирование',
              children: [
                { key: '/users', icon: <TeamOutlined />, label: 'Пользователи' },
                { key: '/devices', icon: <MobileOutlined />, label: 'Устройства и сопряжение' },
              ],
            },
          ]
        : []),
      {
        type: 'group',
        label: 'Аналитика и система',
        children: [
          { key: '/analytics', icon: <BarChartOutlined />, label: 'Аналитика' },
          { key: '/settings', icon: <SettingOutlined />, label: 'Настройки' },
        ],
      },
    ];
  }, [user?.role]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      message.success('Вы вышли из панели');
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <Layout className="app-shell">
      <Sider
        className="app-sider"
        width={244}
        collapsedWidth={0}
        collapsed={collapsed}
        trigger={null}
        collapsible
        style={{ position: 'sticky', top: 0, height: '100vh', zIndex: 30 }}
      >
        <div className="brand">
          <div className="brand-mark">F</div>
          <div className="brand-text">
            <span className="brand-name">Flora</span>
            <span className="brand-sub">Admin Panel</span>
          </div>
        </div>
        <Menu
          className="sider-menu"
          theme="dark"
          mode="inline"
          items={menuItems}
          selectedKeys={[selectedKey]}
          onClick={({ key }) => navigate(key)}
        />
        <div className="sider-footer">
          <a href="/api/docs" target="_blank" rel="noreferrer">
            <ApiOutlined />
            Swagger / API docs
          </a>
        </div>
      </Sider>

      <Layout className="app-main">
        <Header className="app-header">
          <div className="header-left">
            <Button
              type="text"
              aria-label={collapsed ? 'Открыть меню' : 'Свернуть меню'}
              icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={() => setCollapsed((value) => !value)}
            />
            <span className="header-title">{PAGE_TITLES[selectedKey] ?? 'Flora Admin'}</span>
          </div>
          <div className="header-right">
            <Tooltip title="Swagger UI">
              <Button type="text" icon={<ApiOutlined />} href="/api/docs" target="_blank" rel="noreferrer">
                API
              </Button>
            </Tooltip>
            <span className="header-divider" />
            {user && (
              <>
                <div className="header-user">
                  <Avatar
                    size={34}
                    style={{
                      background: 'linear-gradient(135deg, #3ddc97, #1f8f86)',
                      color: '#04110d',
                      fontWeight: 750,
                    }}
                  >
                    {(user.nickname || user.email).slice(0, 1).toUpperCase()}
                  </Avatar>
                  <div className="header-user-name">
                    <strong>{user.nickname}</strong>
                    <small>{user.email}</small>
                  </div>
                  <Tag color={roleColor[user.role]} style={{ marginInlineEnd: 0 }}>
                    {roleLabel[user.role]}
                  </Tag>
                </div>
                <Tooltip title="Выйти">
                  <Button
                    type="text"
                    danger
                    icon={<LogoutOutlined />}
                    loading={loggingOut}
                    onClick={() => void handleLogout()}
                  />
                </Tooltip>
              </>
            )}
          </div>
        </Header>
        <Content className="app-content">
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
};
