import {
  EyeOutlined,
  FireOutlined,
  HeartOutlined,
  PercentageOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Empty,
  Segmented,
  Skeleton,
  Table,
  Tooltip,
  type TableProps,
} from 'antd';
import { useMemo, useState, type ReactNode } from 'react';
import { api, errorMessage } from '../api/client';
import type { CohortRow, MetricsOverview } from '../api/types';
import { ErrorPanel, PageHead } from '../components/ui';
import {
  formatDate,
  formatNumber,
  formatPercent,
} from '../utils/format';

const DAY_OPTIONS = [
  { label: '30 дней', value: 30 },
  { label: '90 дней', value: 90 },
];

const heatColor = (value: number): string => {
  const alpha = 0.07 + Math.min(0.55, value * 0.55);
  return `rgba(61, 220, 151, ${alpha.toFixed(3)})`;
};

const MiniStat = ({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string;
  hint: string;
  icon: ReactNode;
}) => (
  <div className="stat-card">
    <div className="stat-card-top">
      <span className="stat-card-label">{label}</span>
      <span className="stat-card-icon">{icon}</span>
    </div>
    <div className="stat-card-value">{value}</div>
    <div className="stat-card-sub">{hint}</div>
  </div>
);

export const AnalyticsPage = () => {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [days, setDays] = useState(90);

  const query = useQuery<MetricsOverview>({
    queryKey: ['metrics-overview', days],
    queryFn: () => api.get<MetricsOverview>('/admin/metrics/overview', { params: { days } }),
  });

  const recomputeMutation = useMutation({
    mutationFn: () => api.post<{ recomputed: number; from: string; to: string }>('/admin/metrics/recompute', { days }),
    onSuccess: async (data) => {
      message.success(`metrics_daily пересчитаны за ${data.recomputed} дн. (${formatDate(data.from)} — ${formatDate(data.to)})`);
      await queryClient.invalidateQueries({ queryKey: ['metrics-overview'] });
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось пересчитать метрики')),
  });

  const data = query.data;
  const latest = data?.latest;
  const maxWeeks = useMemo(
    () => (data?.cohortRetention ?? []).reduce((max, row) => Math.max(max, row.retention.length), 0),
    [data?.cohortRetention],
  );

  const cohortColumns: TableProps<CohortRow>['columns'] = [
    {
      title: 'Когорта регистрации',
      key: 'cohort',
      fixed: 'left',
      width: 230,
      render: (_, record) => (
        <div>
          <div className="cell-title">Неделя с {formatDate(record.cohort)}</div>
          <div className="cell-sub">{formatNumber(record.size)} пользователей</div>
        </div>
      ),
    },
    ...Array.from({ length: maxWeeks }, (_, week) => ({
      title: week === 0 ? 'Неделя 0' : `+${week} нед.`,
      key: `week-${week}`,
      width: 88,
      align: 'center' as const,
      render: (_: unknown, record: CohortRow) => {
        const value = record.retention[week];
        if (value === null || value === undefined) return <span className="faint">—</span>;
        const active = record.activeUsers[week];
        return (
          <Tooltip
            title={`Активны ${active ?? '—'} из ${record.size} (${formatPercent(value)}) на неделе ${week === 0 ? 'регистрации' : `+${week}`}`}
          >
            <div className="heat-cell" style={{ background: heatColor(value) }}>
              {formatPercent(value)}
            </div>
          </Tooltip>
        );
      },
    })),
  ];

  return (
    <>
      <PageHead
        kicker="Метрики"
        title="Аналитика"
        description="Конверсия в избранное, топ фильмов и retention по недельным когортам регистрации. Источник — activityEvents, sessions_log и users; строки metrics_daily пересчитываются ежечасным cron и по кнопке."
        actions={
          <>
            <Segmented
              options={DAY_OPTIONS}
              value={days}
              onChange={(value) => setDays(Number(value))}
            />
            <Button
              icon={<ReloadOutlined />}
              loading={recomputeMutation.isPending || query.isFetching}
              onClick={() => recomputeMutation.mutate()}
            >
              Пересчитать metrics_daily
            </Button>
          </>
        }
      />

      {query.isError && <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />}

      {query.isLoading && !data ? (
        <Card className="section-card">
          <Skeleton active paragraph={{ rows: 10 }} />
        </Card>
      ) : data && latest ? (
        <>
          <div className="stat-grid">
            <MiniStat
              label="Смотрели фильмы сегодня"
              value={formatNumber(latest.viewUsers)}
              hint="уникальных пользователей с событием view_film"
              icon={<EyeOutlined />}
            />
            <MiniStat
              label="Добавили в избранное"
              value={formatNumber(latest.favoriteUsers)}
              hint="уникальных пользователей с add_favorite"
              icon={<HeartOutlined />}
            />
            <MiniStat
              label="Конверсия в избранное"
              value={formatPercent(latest.favoriteConversionRate)}
              hint="favoriteUsers / viewUsers за сегодня (UTC)"
              icon={<PercentageOutlined />}
            />
            <MiniStat
              label="add_favorite events"
              value={formatNumber(latest.favoriteAdds)}
              hint={`за ${days} дн.: ${formatNumber(data.totals.favoriteAddsInPeriod)}`}
              icon={<FireOutlined />}
            />
          </div>

          <Card
            className="section-card"
            title={`Топ фильмов за ${days} дн.`}
            style={{ marginBottom: 16 }}
          >
            {data.topFilms.length === 0 ? (
              <Alert type="info" showIcon message="За выбранный период нет событий view_film." />
            ) : (
              <div className="rank-list">
                {data.topFilms.map((film, index) => (
                  <div className="rank-row" key={`${film.filmId}-${index}`}>
                    <span className="rank-num">{index + 1}</span>
                    <div style={{ minWidth: 0 }}>
                      <div className="cell-title cell-ellipsis">{film.title}</div>
                      <div className="cell-sub">kinopoiskId {film.filmId}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div
                        style={{
                          width: 140,
                          height: 6,
                          borderRadius: 99,
                          background: 'rgba(255,255,255,0.06)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${Math.max(4, (film.views / data.topFilms[0].views) * 100)}%`,
                            height: '100%',
                            background: 'linear-gradient(90deg, #3ddc97, #55c8e8)',
                            borderRadius: 99,
                          }}
                        />
                      </div>
                      <strong style={{ minWidth: 48, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        {formatNumber(film.views)}
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card
            className="section-card"
            title="Retention по когортам регистрации"
            extra={<span className="faint">активность по activityEvents, UTC-недели с понедельника</span>}
          >
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message="Как читать таблицу"
              description="Когорта — пользователи, зарегистрировавшиеся на одной неделе. Ячейка показывает долю пользователей когорты, у которых была хотя бы одна активность на указанной неделе после регистрации (неделя 0 — неделя самой регистрации). Прочерк — неделя ещё не наступила. Когорты загружаются за последние 8 недель."
            />
            {data.cohortRetention.length === 0 ? (
              <Empty description="Пользователей за последние 8 недель пока нет" />
            ) : (
              <div className="cohort-scroll">
                <Table<CohortRow>
                  className="cohort-table"
                  rowKey="cohort"
                  columns={cohortColumns}
                  dataSource={data.cohortRetention}
                  pagination={false}
                  scroll={{ x: Math.max(680, 230 + maxWeeks * 92) }}
                />
              </div>
            )}
          </Card>
        </>
      ) : null}
    </>
  );
};
