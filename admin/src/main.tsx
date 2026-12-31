import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp, ConfigProvider, theme as antdTheme } from 'antd';
import ruRU from 'antd/locale/ru_RU';
import dayjs from 'dayjs';
import 'dayjs/locale/ru';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import './styles/global.css';

dayjs.locale('ru');

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 10_000,
    },
  },
});

const basename = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfigProvider
      locale={ruRU}
      theme={{
        algorithm: antdTheme.darkAlgorithm,
        token: {
          colorPrimary: '#3ddc97',
          colorInfo: '#3ddc97',
          colorSuccess: '#3ddc97',
          colorWarning: '#f3bd58',
          colorError: '#ff766d',
          colorBgBase: '#08110f',
          colorBgContainer: '#101d1a',
          colorBgElevated: '#15241f',
          colorBorder: '#243a33',
          colorBorderSecondary: '#1b2e28',
          colorText: '#e8f4ef',
          colorTextSecondary: '#91aaa2',
          colorTextTertiary: '#607a73',
          borderRadius: 12,
          controlHeight: 36,
          fontFamily:
            "'Inter', 'Segoe UI', 'SF Pro Display', -apple-system, BlinkMacSystemFont, sans-serif",
          fontSize: 14,
          wireframe: false,
        },
        components: {
          Layout: {
            bodyBg: 'transparent',
            headerBg: 'transparent',
            siderBg: '#07100e',
          },
          Menu: {
            darkItemBg: 'transparent',
            darkSubMenuItemBg: 'transparent',
            darkItemSelectedBg: 'rgba(61, 220, 151, 0.12)',
            darkItemSelectedColor: '#6bf0b7',
          },
          Card: {
            colorBgContainer: '#101d1a',
          },
          Table: {
            headerBg: '#12211e',
            headerColor: '#91aaa2',
            rowHoverBg: 'rgba(255, 255, 255, 0.03)',
            borderColor: '#1f332d',
          },
          Modal: {
            contentBg: '#13231f',
            headerBg: 'transparent',
          },
          Drawer: {
            colorBgElevated: '#10201c',
          },
        },
      }}
    >
      <AntApp>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter basename={basename}>
            <App />
          </BrowserRouter>
        </QueryClientProvider>
      </AntApp>
    </ConfigProvider>
  </StrictMode>,
);

