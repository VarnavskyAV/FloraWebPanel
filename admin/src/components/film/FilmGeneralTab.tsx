import { ReloadOutlined, SaveOutlined, UploadOutlined } from '@ant-design/icons';
import { useMutation } from '@tanstack/react-query';
import {
  App,
  Button,
  Col,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
  Upload,
  type UploadProps,
} from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, errorMessage } from '../../api/client';
import type { FilmDetail } from '../../api/types';
import {
  ALL_FORM_FIELDS,
  FILM_FIELD_LABELS,
  FILM_FORM_GROUPS,
  type FilmFormField,
} from '../../filmFields';
import { SourceTag } from '../ui';

type FormValues = Record<string, any>;

const normalizeFieldValue = (field: FilmFormField, value: unknown): unknown => {
  if (field.kind === 'switch') return Boolean(value);
  if (field.kind === 'integer' || field.kind === 'float') {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (field.kind === 'tags') {
    if (!Array.isArray(value)) return [];
    return Array.from(new Set(value.map((v) => String(v).trim()).filter(Boolean)));
  }
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text.length > 0 ? text : null;
};

const buildFormValues = (film: FilmDetail): FormValues => {
  const source = film as unknown as Record<string, unknown>;
  return Object.fromEntries(
    ALL_FORM_FIELDS.map((field) => [field.key, normalizeFieldValue(field, source[field.key])]),
  );
};

const sameValue = (left: unknown, right: unknown): boolean => {
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => value === right[index]);
  }
  return left === right;
};

/** URL-поле с загрузкой изображения в MinIO (POST /uploads/images). */
const ImageFieldInput = ({
  value,
  onChange,
  placeholder,
}: {
  value?: string | null;
  onChange?: (value: string | null) => void;
  placeholder?: string;
}) => {
  const { message } = App.useApp();
  const [uploading, setUploading] = useState(false);

  const customRequest: UploadProps['customRequest'] = async (options) => {
    setUploading(true);
    try {
      const result = await api.uploadImage(options.file as File, 'posters');
      onChange?.(result.url);
      options.onSuccess?.(result);
      message.success('Изображение загружено в MinIO');
    } catch (error) {
      options.onError?.(error as Error);
      message.error(errorMessage(error, 'Не удалось загрузить изображение'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="image-field">
      <Input
        value={value ?? ''}
        placeholder={placeholder ?? 'https://… или /storage/…'}
        onChange={(event) => onChange?.(event.target.value.trim() ? event.target.value : null)}
        allowClear
      />
      <Upload
        showUploadList={false}
        accept="image/jpeg,image/png,image/webp,image/gif"
        customRequest={customRequest}
      >
        <Button icon={<UploadOutlined />} loading={uploading}>
          Загрузить
        </Button>
      </Upload>
    </div>
  );
};

const renderInput = (field: FilmFormField) => {
  switch (field.kind) {
    case 'switch':
      return <Switch />;
    case 'integer':
    case 'float':
      return (
        <InputNumber
          style={{ width: '100%' }}
          step={field.kind === 'float' ? 0.1 : 1}
          placeholder={field.placeholder}
        />
      );
    case 'textarea':
      return (
        <Input.TextArea
          rows={field.key === 'description' ? 5 : 3}
          maxLength={field.maxLength}
          showCount={Boolean(field.maxLength)}
          placeholder={field.placeholder}
        />
      );
    case 'image':
      return <ImageFieldInput placeholder={field.placeholder} />;
    case 'tags':
      return (
        <Select
          mode="tags"
          open={false}
          suffixIcon={null}
          tokenSeparators={[',', ';']}
          placeholder={field.placeholder ?? 'Добавьте значения и нажмите Enter'}
          style={{ width: '100%' }}
        />
      );
    default:
      return (
        <Input
          maxLength={field.maxLength}
          showCount={Boolean(field.maxLength)}
          placeholder={field.placeholder}
        />
      );
  }
};

export const FilmGeneralTab = ({
  film,
  onChanged,
}: {
  film: FilmDetail;
  onChanged: () => Promise<void> | void;
}) => {
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<FormValues>();
  const initialRef = useRef<FormValues>({});
  const sourceValues = useMemo(() => buildFormValues(film), [film]);

  useEffect(() => {
    initialRef.current = sourceValues;
    form.setFieldsValue(sourceValues);
  }, [sourceValues, form]);

  const updateMutation = useMutation({
    mutationFn: (updates: FormValues) => api.patch<FilmDetail>(`/admin/films/${film.id}`, updates),
    onSuccess: async (data, updates) => {
      message.success(
        `Сохранено полей: ${Object.keys(updates).length}. Они добавлены в fieldOverrides и защищены от resync.`,
      );
      const next = buildFormValues(data);
      initialRef.current = next;
      form.setFieldsValue(next);
      await onChanged();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось сохранить изменения')),
  });

  const lockMutation = useMutation({
    mutationFn: (nextSource: 'manual' | 'kinopoisk') =>
      api.patch<FilmDetail>(`/admin/films/${film.id}`, { source: nextSource }),
    onSuccess: async (data, nextSource) => {
      message.success(
        nextSource === 'manual'
          ? 'Включена полная ручная блокировка: resync не меняет нормализованные поля.'
          : 'Ручная блокировка снята. Поля из fieldOverrides по-прежнему защищены.',
      );
      const next = buildFormValues(data);
      initialRef.current = next;
      form.setFieldsValue(next);
      await onChanged();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось изменить режим source')),
  });

  const isDirty = (): boolean => {
    const current = form.getFieldsValue();
    return ALL_FORM_FIELDS.some(
      (field) => !sameValue(normalizeFieldValue(field, current[field.key]), initialRef.current[field.key]),
    );
  };

  const handleSave = (values: FormValues) => {
    const updates: FormValues = {};
    for (const field of ALL_FORM_FIELDS) {
      const next = normalizeFieldValue(field, values[field.key]);
      if (!sameValue(next, initialRef.current[field.key])) updates[field.key] = next;
    }
    if (Object.keys(updates).length === 0) {
      message.info('Изменений нет');
      return;
    }
    updateMutation.mutate(updates);
  };

  const toggleManualLock = () => {
    const nextSource = film.source === 'manual' ? 'kinopoisk' : 'manual';
    if (!isDirty()) {
      lockMutation.mutate(nextSource);
      return;
    }
    modal.confirm({
      title: 'Есть несохранённые изменения',
      content: 'Переключение режима source сбросит несохранённые правки формы. Продолжить?',
      okText: 'Продолжить',
      cancelText: 'Отмена',
      onOk: () => lockMutation.mutate(nextSource),
    });
  };

  const overrideLabels = film.fieldOverrides.map((column) => FILM_FIELD_LABELS[column] ?? column);

  return (
    <>
      <div className="source-box">
        <div style={{ minWidth: 0 }}>
          <Space wrap size={8}>
            <SourceTag source={film.source} />
            <Tag>Ручных переопределений: {film.fieldOverrides.length}</Tag>
          </Space>
          <p>
            {film.source === 'kinopoisk' &&
              'Все нормализованные поля получены из Кинопоиска. Resync будет обновлять их обычным образом.'}
            {film.source === 'mixed' &&
              'Изменённые вручную поля перечислены в fieldOverrides: resync их не перезапишет, остальные поля продолжат обновляться.'}
            {film.source === 'manual' &&
              'Режим manual: resync обновит raw_json, sourceVersion и lastSyncAt, но ни одно нормализованное поле не будет изменено.'}
          </p>
          {overrideLabels.length > 0 && (
            <div className="tag-row">
              {overrideLabels.map((label) => (
                <Tag color="gold" key={label}>
                  {label}
                </Tag>
              ))}
            </div>
          )}
        </div>
        <Tooltip
          title={
            film.source === 'manual'
              ? 'Снять полную блокировку. Поля из fieldOverrides останутся защищены.'
              : 'Включить полную блокировку: resync перестанет менять нормализованные поля.'
          }
        >
          <Button loading={lockMutation.isPending} onClick={toggleManualLock} style={{ flex: '0 0 auto' }}>
            {film.source === 'manual' ? 'Снять ручную блокировку' : 'Включить ручную блокировку'}
          </Button>
        </Tooltip>
      </div>

      <Form<FormValues> form={form} layout="vertical" onFinish={handleSave} requiredMark={false}>
        {FILM_FORM_GROUPS.map((group) => (
          <div className="form-section" key={group.title}>
            <h3>{group.title}</h3>
            {group.description && <div className="field-hint" style={{ marginTop: -8, marginBottom: 14 }}>{group.description}</div>}
            <Row gutter={[16, 0]}>
              {group.fields.map((field) => (
                <Col
                  xs={24}
                  md={field.kind === 'textarea' || field.kind === 'tags' ? 24 : 12}
                  key={field.key}
                >
                  <Form.Item
                    name={field.key}
                    label={field.label}
                    valuePropName={field.kind === 'switch' ? 'checked' : 'value'}
                  >
                    {renderInput(field)}
                  </Form.Item>
                </Col>
              ))}
            </Row>
          </div>
        ))}

        <div className="editor-footer">
          <Button
            type="primary"
            htmlType="submit"
            icon={<SaveOutlined />}
            loading={updateMutation.isPending}
          >
            Сохранить изменения
          </Button>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => {
              form.setFieldsValue(initialRef.current);
              message.info('Несохранённые изменения сброшены');
            }}
          >
            Сбросить форму
          </Button>
          <span className="field-hint">
            Отправляются только изменённые поля; каждое из них попадает в fieldOverrides и защищается от resync.
            Страны и жанры при изменении заменяют список целиком.
          </span>
        </div>
      </Form>
    </>
  );
};
