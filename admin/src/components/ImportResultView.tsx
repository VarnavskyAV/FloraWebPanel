import { Alert, Space, Tag, Typography } from 'antd';
import type { ImportChange, ImportItem, ImportResult } from '../api/types';
import { importActionColor, importActionLabel } from '../utils/format';

const formatValue = (value: unknown): string => {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value.length > 180 ? `${value.slice(0, 177)}…` : value;
  if (typeof value === 'boolean') return value ? 'да' : 'нет';
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);
  try {
    const text = JSON.stringify(value);
    return text.length > 200 ? `${text.slice(0, 197)}…` : text;
  } catch {
    return String(value);
  }
};

const ChangeRow = ({ change }: { change: ImportChange }) => (
  <div className="diff-change-row">
    <span>{change.label}</span>
    <div>
      <code>{formatValue(change.from)}</code>
      <span className="diff-arrow">→</span>
      <code className="after">{formatValue(change.to)}</code>
    </div>
  </div>
);

const ItemBlock = ({ item }: { item: ImportItem }) => (
  <div className="diff-item">
    <div className="diff-item-head">
      <Tag color={importActionColor[item.action]} style={{ marginInlineEnd: 0 }}>
        {importActionLabel[item.action]}
      </Tag>
      <span className="diff-item-title">
        {item.title || (item.kinopoiskId !== null ? `kinopoiskId ${item.kinopoiskId}` : `Строка #${item.index + 1}`)}
      </span>
      {item.kinopoiskId !== null && <span className="muted">KP {item.kinopoiskId}</span>}
      {item.rawChanged && <Tag color="cyan">raw_json изменён</Tag>}
      {item.sourceVersionChanged && (
        <Tag color="geekblue">
          источник: {item.previousSourceVersion || '—'} → {item.sourceVersion}
        </Tag>
      )}
    </div>

    {item.error && (
      <Alert
        type="error"
        showIcon
        message={item.error}
        style={{ marginTop: 8, marginBottom: 4 }}
      />
    )}

    {item.lockedFields && item.lockedFields.length > 0 && (
      <div className="audio-state">
        <Tag color="gold" style={{ marginInlineEnd: 0 }}>
          Защищено ручными правками
        </Tag>
        <span>{item.lockedFields.join(', ')}</span>
      </div>
    )}

    {item.changes.length > 0 && (
      <div className="diff-changes" style={{ maxHeight: 280, overflowY: 'auto' }}>
        {item.changes.map((change) => (
          <ChangeRow change={change} key={change.field} />
        ))}
      </div>
    )}

    {!item.error && item.changes.length === 0 && item.action !== 'failed' && (
      <div className="field-hint" style={{ marginTop: 2 }}>
        Нормализованные поля и связи не изменились.
      </div>
    )}

    {item.warnings.length > 0 && (
      <Typography.Paragraph
        type="warning"
        style={{ marginTop: 10, marginBottom: 0, fontSize: 12, lineHeight: 1.5 }}
      >
        {item.warnings.slice(0, 8).map((warning) => (
          <span key={warning} style={{ display: 'block' }}>
            • {warning}
            {item.warnings.length > 8 && warning === item.warnings[7] ? ' …' : ''}
          </span>
        ))}
      </Typography.Paragraph>
    )}
  </div>
);

export const ImportResultView = ({ result }: { result: ImportResult }) => (
  <div>
    <Space wrap size={[8, 8]} style={{ marginBottom: 14 }}>
      <Tag color={result.dryRun ? 'blue' : 'green'} style={{ marginInlineEnd: 0 }}>
        {result.dryRun ? 'PREVIEW · dry run' : 'ИМПОРТ ВЫПОЛНЕН'}
      </Tag>
      <span className="muted">
        Строк: <strong>{result.summary.total}</strong>
      </span>
      <span style={{ color: '#6bf0b7' }}>создано: {result.summary.created}</span>
      <span style={{ color: '#69c8ff' }}>обновлено: {result.summary.updated}</span>
      <span className="muted">без изменений: {result.summary.unchanged}</span>
      {result.summary.failed > 0 && <span className="danger-text">ошибок: {result.summary.failed}</span>}
      <span className="faint">версия источника: {result.sourceVersion}</span>
    </Space>
    {result.summary.failed > 0 && (
      <Alert
        type="warning"
        showIcon
        message={`${result.summary.failed} строк(и) с ошибками — остальные обработаны независимо`}
        style={{ marginBottom: 12 }}
      />
    )}
    {result.items.map((item) => (
      <ItemBlock item={item} key={`${item.index}-${item.kinopoiskId ?? 'invalid'}`} />
    ))}
  </div>
);

