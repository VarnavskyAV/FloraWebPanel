import { CheckCircleOutlined, EyeOutlined } from '@ant-design/icons';
import { useMutation } from '@tanstack/react-query';
import { Alert, App, Button, Input, Modal, Space } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../../api/client';
import type { FilmDetail, ImportResult } from '../../api/types';
import { ImportResultView } from '../ImportResultView';

/**
 * Импорт JSON в конкретную карточку: preview diff → подтверждение.
 * Тело запроса — один объект Кинопоиска; kinopoiskId обязан совпасть с текущим фильмом,
 * иначе backend вернёт ошибку строки, не затронув другие фильмы.
 */
export const FilmImportModal = ({
  open,
  film,
  onClose,
  onImported,
}: {
  open: boolean;
  film: FilmDetail;
  onClose: () => void;
  onImported: () => Promise<void> | void;
}) => {
  const { message } = App.useApp();
  const [text, setText] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const wasOpen = useRef(false);
  const loadedFilmId = useRef<string | null>(null);

  useEffect(() => {
    if (open && (!wasOpen.current || loadedFilmId.current !== film.id)) {
      const source = film.rawJson ?? { kinopoiskId: film.kinopoiskId };
      setText(JSON.stringify(source, null, 2));
      setParseError(null);
      setPreview(null);
      setResult(null);
      loadedFilmId.current = film.id;
    }
    wasOpen.current = open;
  }, [open, film.id, film.kinopoiskId, film.rawJson]);

  const parseInput = (): unknown | null => {
    try {
      const parsed: unknown = JSON.parse(text);
      setParseError(null);
      return parsed;
    } catch (error) {
      setParseError(errorMessage(error, 'Некорректный JSON'));
      return null;
    }
  };

  const previewMutation = useMutation({
    mutationFn: (payload: unknown) => api.post<ImportResult>('/admin/films/import?dryRun=true', payload),
    onSuccess: (data) => {
      setPreview(data);
      setResult(null);
      if (data.summary.failed > 0) {
        message.warning('Preview содержит ошибки — импорт не будет выполнен, пока они не устранены.');
      }
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось построить preview')),
  });

  const importMutation = useMutation({
    mutationFn: (payload: unknown) => api.post<ImportResult>('/admin/films/import', payload),
    onSuccess: async (data) => {
      setResult(data);
      setPreview(null);
      message.success(`Импорт в карточку выполнен: ${data.items[0]?.action ?? 'ok'}`);
      await onImported();
    },
    onError: (error) => message.error(errorMessage(error, 'Импорт не выполнен')),
  });

  const handlePreview = () => {
    const payload = parseInput();
    if (payload !== null) previewMutation.mutate(payload);
  };

  const handleImport = () => {
    if (!preview) return;
    const payload = parseInput();
    if (payload !== null) importMutation.mutate(payload);
  };

  const canConfirm = Boolean(preview) && preview!.summary.failed < preview!.summary.total;

  return (
    <Modal
      open={open}
      title="Импорт JSON в карточку"
      width={920}
      onCancel={onClose}
      footer={
        <Space wrap>
          <Button onClick={onClose}>Закрыть</Button>
          <Button
            icon={<EyeOutlined />}
            loading={previewMutation.isPending}
            disabled={!text.trim()}
            onClick={handlePreview}
          >
            Preview diff
          </Button>
          <Button
            type="primary"
            icon={<CheckCircleOutlined />}
            loading={importMutation.isPending}
            disabled={!canConfirm}
            onClick={handleImport}
          >
            Подтвердить импорт
          </Button>
        </Space>
      }
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 12 }}
        message={
          <span>
            kinopoiskId карточки: <strong>{film.kinopoiskId}</strong>. Новые данные обновят raw_json;
            поля из fieldOverrides и режим source=manual защищены от перезаписи.
          </span>
        }
      />
      <Input.TextArea
        className="json-editor"
        rows={14}
        spellCheck={false}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setPreview(null);
          setResult(null);
          setParseError(null);
        }}
      />
      {parseError && <Alert type="error" showIcon message={parseError} style={{ marginTop: 12 }} />}

      {preview && (
        <div style={{ marginTop: 16 }}>
          <div className="tab-section-title">Preview diff</div>
          {preview.summary.failed > 0 && (
            <Alert
              type="warning"
              showIcon
              message="В строке есть ошибка. Подтверждение недоступно, пока ошибка не устранена."
              style={{ marginBottom: 12 }}
            />
          )}
          <ImportResultView result={preview} />
        </div>
      )}

      {result && (
        <div style={{ marginTop: 16 }}>
          <div className="tab-section-title">Результат импорта</div>
          <ImportResultView result={result} />
        </div>
      )}
    </Modal>
  );
};

