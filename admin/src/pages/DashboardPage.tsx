import {
  ClockCircleOutlined,
  EyeOutlined,
  FireOutlined,
  ReloadOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Row,
  Segmented,
  Skeleton,
  Tag,
} from 'antd';
import { useState, type ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api/client';
import type { MetricsOverview } from '../api/types';
import { ErrorPanel, PageHead } from '../components/ui';
import {
  formatDuration,
  formatNumber,
  formatPercent,
  formatShortDate,
} from '../utils/format';

const DAY_OPTIONS = [
  { label: '7 дней', value: 7 },
  { label: '30 дней', value: 30 },
  { label: '90 дней', value: 90 },
];

const CHART_TOOLTIP_STYLE = {
  background: '#0d1b18',
  border: '1px solid #294137',
  borderRadius: 12,
  color: '#e8f4ef',
};

const StatCard = ({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: ReactNode;
}) => (
  <div className="stat-card">
    <div className="stat-card-top">
      <span className="stat-card-label">{label}</span>
      <span className="stat-card-icon">{icon}</span>
    </div>
    <div className="stat-card-value">{value}</div>
    {sub && <div className="stat-card-sub">{sub}</div>}
  </div>
);

export const DashboardPage = () => {
  const [days, setDays] = useState(30);
  const query = useQuery<MetricsOverview>({
    queryKey: ['metrics-overview', days],
    queryFn: () => api.get<MetricsOverview>('/admin/metrics/overview', { params: { days } }),
    placeholderData: keepPreviousData,
  });

  const data = query.data;
  const chartData = (data?.series ?? []).map((row) => ({
    ...row,
    label: formatShortDate(row.date),
  }));

  return (
    <>
      <PageHead
        kicker="Обзор"
        title="Дашборд"
        description="Активность пользователей, сессии, избранное и топ фильмов. Метрики считаются по activityEvents и sessions_log и обновляются cron-задачей каждый час."
        actions={
          <>
            <Segmented
              options={DAY_OPTIONS}
              value={days}
              onChange={(value) => setDays(Number(value))}
            />
            <Button icon={<ReloadOutlined />} loading={query.isFetching} onClick={() => void query.refetch()}>
              Обновить
            </Button>
          </>
        }
      />

      {query.isError && <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />}

      {query.isLoading && !data ? (
        <Card className="section-card">
          <Skeleton active paragraph={{ rows: 8 }} />
        </Card>
      ) : data ? (
        <>
          <div className="stat-grid">
            <StatCard
              label="DAU"
              value={formatNumber(data.latest.dau)}
              sub="уникальных пользователей с событиями за сегодня (UTC)"
              icon={<TeamOutlined />}
            />
            <StatCard
              label="WAU"
              value={formatNumber(data.latest.wau)}
              sub="активность за последние 7 дней"
              icon={<FireOutlined />}
            />
            <StatCard
              label="MAU"
              value={formatNumber(data.latest.mau)}
              sub="активность за последние 30 дней"
              icon={<EyeOutlined />}
            />
            <StatCard
              label="Средняя сессия"
              value={formatDuration(data.latest.avgSessionDurationSeconds)}
              sub={`${formatNumber(data.latest.sessionsStarted)} сессий начато сегодня`}
              icon={<ClockCircleOutlined />}
            />
          </div>

          <div className="dash-grid">
            <Card
              className="section-card"
              title="Активность пользователей"
              extra={<span className="faint">{formatShortDate(chartData[0]?.date)} — {formatShortDate(chartData[chartData.length - 1]?.date)}</span>}
            >
              {chartData.length === 0 ? (
                <Alert type="info" showIcon message="За выбранный период метрик пока нет." />
              ) : (
                <div className="chart-wrap" style={{ height: 320 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                      <defs>
                        <linearGradient id="fillDau" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#3ddc97" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="#3ddc97" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="fillWau" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#55c8e8" stopOpacity={0.22} />
                          <stop offset="100%" stopColor="#55c8e8" stopOpacity={0.01} />
                        </linearGradient>
                        <linearGradient id="fillMau" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#b99bff" stopOpacity={0.16} />
                          <stop offset="100%" stopColor="#b99bff" stopOpacity={0.01} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="#1d302a" strokeDasharray="4 6" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: '#7d968e', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        minTickGap={24}
                      />
                      <YAxis
                        tick={{ fill: '#7d968e', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        allowDecimals={false}
                      />
                      <ChartTooltip
                        contentStyle={CHART_TOOLTIP_STYLE}
                        labelStyle={{ color: '#cfe4dc', marginBottom: 4 }}
                        formatter={(value, name) => [formatNumber(Number(value)), name]}
                      />
                      <Area
                        type="monotone"
                        dataKey="mau"
                        name="MAU"
                        stroke="#b99bff"
                        strokeWidth={1.8}
                        fill="url(#fillMau)"
                        dot={false}
                      />
                      <Area
                        type="monotone"
                        dataKey="wau"
                        name="WAU"
                        stroke="#55c8e8"
                        strokeWidth={1.8}
                        fill="url(#fillWau)"
                        dot={false}
                      />
                      <Area
                        type="monotone"
                        dataKey="dau"
                        name="DAU"
                        stroke="#3ddc97"
                        strokeWidth={2.4}
                        fill="url(#fillDau)"
                        dot={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
              <div className="chart-legend" style={{ marginTop: 6 }}>
                <span><i className="legend-dot" style={{ background: '#3ddc97' }} />DAU</span>
                <span><i className="legend-dot" style={{ background: '#55c8e8' }} />WAU</span>
                <span><i className="legend-dot" style={{ background: '#b99bff' }} />MAU</span>
              </div>
            </Card>

            <div style={{ display: 'grid', gap: 16 }}>
              <Card className="section-card" title="Сессии и новые пользователи">
                <div className="chart-wrap" style={{ height: 176 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData.slice(-14)} margin={{ top: 4, right: 0, left: -26, bottom: 0 }}>
                      <CartesianGrid stroke="#1d302a" strokeDasharray="4 6" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: '#7d968e', fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        minTickGap={18}
                      />
                      <YAxis tick={{ fill: '#7d968e', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                      <ChartTooltip
                        contentStyle={CHART_TOOLTIP_STYLE}
                        labelStyle={{ color: '#cfe4dc', marginBottom: 4 }}
                        formatter={(value, name) => [formatNumber(Number(value)), name]}
                      />
                      <Bar dataKey="sessionsStarted" name="Сессии" fill="#3ddc97" radius={[4, 4, 0, 0]} maxBarSize={16} />
                      <Bar dataKey="newUsers" name="Новые" fill="#3f7f9e" radius={[4, 4, 0, 0]} maxBarSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="chart-legend" style={{ marginTop: 4 }}>
                  <span><i className="legend-dot" style={{ background: '#3ddc97' }} />Сессии</span>
                  <span><i className="legend-dot" style={{ background: '#3f7f9e' }} />Новые пользователи</span>
                </div>
              </Card>

              <Card className="section-card" title="Воронка избранного сегодня">
                <div className="meta-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', marginBottom: 0 }}>
                  <div className="meta-tile">
                    <div className="meta-tile-label">Смотрели фильм</div>
                    <div className="meta-tile-value">{formatNumber(data.latest.viewUsers)}</div>
                  </div>
                  <div className="meta-tile">
                    <div className="meta-tile-label">Добавили в избранное</div>
                    <div className="meta-tile-value">{formatNumber(data.latest.favoriteUsers)}</div>
                  </div>
                  <div className="meta-tile">
                    <div className="meta-tile-label">Конверсия</div>
                    <div className="meta-tile-value" style={{ color: '#6bf0b7' }}>
                      {formatPercent(data.latest.favoriteConversionRate)}
                    </div>
                  </div>
                  <div className="meta-tile">
                    <div className="meta-tile-label">add_favorite events</div>
                    <div className="meta-tile-value">{formatNumber(data.latest.favoriteAdds)}</div>
                  </div>
                </div>
              </Card>
            </div>
          </div>

          <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
            <Col xs={24} xl={14}>
              <Card className="section-card" title={`Топ фильмов за ${days} дн.`} style={{ height: '100%' }}>
                {data.topFilms.length === 0 ? (
                  <Alert type="info" showIcon message="Пока нет событий view_film за выбранный период." />
                ) : (
                  <div className="rank-list">
                    {data.topFilms.map((film, index) => (
                      <div className="rank-row" key={`${film.filmId}-${index}`}>
                        <span className="rank-num">{index + 1}</span>
                        <div style={{ minWidth: 0 }}>
                          <div className="cell-title cell-ellipsis">{film.title}</div>
                          <div className="cell-sub">kinopoiskId {film.filmId}</div>
                        </div>
                        <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{formatNumber(film.views)}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </Col>
            <Col xs={24} xl={10}>
              <Card className="section-card" title="Сводка каталога" style={{ height: '100%' }}>
                <Descriptions
                  column={1}
                  size="small"
                  styles={{
                    label: { color: '#91aaa2', width: 190 },
                    content: { color: '#e8f4ef', fontWeight: 600 },
                  }}
                  items={[
                    { key: 'users', label: 'Пользователей', children: formatNumber(data.totals.users) },
                    {
                      key: 'films',
                      label: 'Фильмов в каталоге',
                      children: (
                        <span>
                          {formatNumber(data.totals.films)}
                          {data.totals.blockedFilms > 0 && (
                            <Tag color="red" style={{ marginInlineStart: 8 }}>
                              {formatNumber(data.totals.blockedFilms)} заблокировано
                            </Tag>
                          )}
                        </span>
                      ),
                    },
                    { key: 'collections', label: 'Публичных подборок', children: formatNumber(data.totals.publicCollections) },
                    { key: 'favorites', label: 'Записей в избранном', children: formatNumber(data.totals.favorites) },
                    { key: 'sessions', label: 'Сессий за период', children: formatNumber(data.totals.sessionsInPeriod) },
                    { key: 'events', label: 'Событий за период', children: formatNumber(data.totals.eventsInPeriod) },
                    { key: 'new', label: 'Новых пользователей', children: formatNumber(data.totals.newUsersInPeriod) },
                  ]}
                />
              </Card>
            </Col>
          </Row>
        </>
      ) : null}
    </>
  );
};
