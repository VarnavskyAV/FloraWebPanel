import { Navigate, Route, Routes } from 'react-router-dom';
import { AllohaPage } from './pages/AllohaPage';
import { AuthProvider } from './auth/AuthContext';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { AppLayout } from './components/AppLayout';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { CollectionsPage } from './pages/CollectionsPage';
import { DashboardPage } from './pages/DashboardPage';
import { DevicesPage } from './pages/DevicesPage';
import { FilmDetailPage } from './pages/FilmDetailPage';
import { FilmImportPage } from './pages/FilmImportPage';
import { FilmsPage } from './pages/FilmsPage';
import { KinopoiskPage } from './pages/KinopoiskPage';
import { LoginPage } from './pages/LoginPage';
import { ModerationPage } from './pages/ModerationPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { SettingsPage } from './pages/SettingsPage';
import { UsersPage } from './pages/UsersPage';

export const App = () => (
  <AuthProvider>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="films" element={<FilmsPage />} />
          <Route path="films/import" element={<FilmImportPage />} />
          <Route path="kinopoisk" element={<KinopoiskPage />} />
          <Route path="alloha" element={<AllohaPage />} />
          <Route path="films/:id" element={<FilmDetailPage />} />
          <Route path="collections" element={<CollectionsPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="devices" element={<DevicesPage />} />
          <Route path="moderation" element={<ModerationPage />} />
          <Route path="analytics" element={<AnalyticsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  </AuthProvider>
);
