import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  App,
  Button,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  type TableProps,
} from 'antd';
import { useState } from 'react';
import { api, errorMessage } from '../../api/client';
import type {
  FilmAdminListItem,
  FilmDetail,
  FilmRelation,
  FilmSummary,
  Paginated,
} from '../../api/types';
import { RELATION_TYPE_OPTIONS } from '../../filmFields';
import { FilmCover } from '../ui';

interface RelationFormValues {
  relationType: FilmRelation['relationType'];
  targetFilmId?: string;
  externalUrl?: string;
  title?: string;
  description?: string;
  priority: number;
  metadata?: string;
}

const RELATION_COLORS: Record<FilmRelation['relationType'], string> = {
  related: 'cyan',
  sequel: 'green',
  prequel: 'purple',
  same_universe: 'geekblue',
  external_page: 'default',
};

export const FilmRelationsTab = ({
  film,
  onChanged,
}: {
  film: FilmDetail;
  onChanged: () => Promise<void> | void;
}) => {
  const { message } = App.useApp();
  const [form] = Form.useForm<RelationFormValues>();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FilmRelation | null>(null);
  const [targetMode, setTargetMode] = useState<'film' | 'external'>('film');
  const [selectedTarget, setSelectedTarget] = useState<FilmSummary | null>(null);
  const [filmSearch, setFilmSearch] = useState('');

  const targetsQuery = useQuery<Paginated<FilmAdminListItem>>({
    queryKey: ['relation-target-search', filmSearch],
    queryFn: () =>
      api.get<Paginated<FilmAdminListItem>>('/admin/films', {
        params: { q: filmSearch.trim() || undefined, page: 1, limit: 20 },
      }),
    enabled: modalOpen && targetMode === 'film',
  });

  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => {
      const url = editing
        ? `/admin/films/${film.id}/relations/${editing.id}`
        : `/admin/films/${film.id}/relations`;
      return editing
        ? api.patch<FilmRelation>(url, payload)
        : api.post<FilmRelation>(url, payload);
    },
    onSuccess: async () => {
      message.success(editing ? 'Связь обновлена' : 'Связь добавлена');
      setModalOpen(false);
      setEditing(null);
      await onChanged();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось сохранить связь')),
  });

  const deleteMutation = useMutation({
    mutationFn: (relationId: string) =>
      api.delete<{ deleted: boolean }>(`/admin/films/${film.id}/relations/${relationId}`),
    onSuccess: async () => {
      message.success('Связь удалена');
      await onChanged();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось удалить связь')),
  });

  const openCreate = () => {
    setEditing(null);
    setTargetMode('film');
    setSelectedTarget(null);
    setFilmSearch('');
    form.resetFields();
    form.setFieldsValue({ relationType: 'related', priority: 100 });
    setModalOpen(true);
  };

  const openEdit = (relation: FilmRelation) => {
    setEditing(relation);
    const mode = relation.targetFilmId ? 'film' : 'external';
    setTargetMode(mode);
    setSelectedTarget(relation.targetFilm ?? null);
    setFilmSearch('');
    form.setFieldsValue({
      relationType: relation.relationType,
      targetFilmId: relation.targetFilmId ?? undefined,
      externalUrl: relation.externalUrl ?? undefined,
      title: relation.title ?? undefined,
      description: relation.description ?? undefined,
      priority: relation.priority,
      metadata:
        relation.metadata && Object.keys(relation.metadata).length > 0
          ? JSON.stringify(relation.metadata, null, 2)
          : undefined,
    });
    setModalOpen(true);
  };

  const submit = (values: RelationFormValues) => {
    if (targetMode === 'film') {
      if (!values.targetFilmId) {
        message.error('Выберите связанный фильм');
        return;
      }
    } else {
      const url = values.externalUrl?.trim();
      if (!url || !/^https?:\/\//i.test(url)) {
        message.error('Укажите внешний URL, начинающийся с http(s)://');
        return;
      }
    }
    let metadata: unknown = null;
    if (values.metadata?.trim()) {
      try {
        metadata = JSON.parse(values.metadata);
      } catch (error) {
        message.error(`metadata не является корректным JSON: ${errorMessage(error)}`);
        return;
      }
    }
    saveMutation.mutate({
      relationType: values.relationType,
      targetFilmId: targetMode === 'film' ? values.targetFilmId : null,
      externalUrl: targetMode === 'external' ? values.externalUrl?.trim() : null,
      title: values.title?.trim() || null,
      description: values.description?.trim() || null,
      priority: values.priority ?? 100,
      metadata,
    });
  };

  const filmOptions = (targetsQuery.data?.items ?? []).map((item) => ({
    value: item.id,
    label: `${item.nameRu || item.nameEn || item.nameOriginal || 'Без названия'} · KP ${item.kinopoiskId}${
      item.isBlocked ? ' · заблокирован' : ''
    }`,
  }));
  if (selectedTarget && !filmOptions.some((option) => option.value === selectedTarget.id)) {
    filmOptions.unshift({
      value: selectedTarget.id,
      label: `${selectedTarget.nameRu || selectedTarget.nameEn || `KP ${selectedTarget.kinopoiskId}`} · KP ${selectedTarget.kinopoiskId}${
        selectedTarget.isBlocked ? ' · заблокирован' : ''
      }`,
    });
  }

  const columns: TableProps<FilmRelation>['columns'] = [
    {
      title: 'Тип',
      dataIndex: 'relationType',
      key: 'relationType',
      width: 145,
      render: (value: FilmRelation['relationType']) => (
        <Tag color={RELATION_COLORS[value]}>{value}</Tag>
      ),
    },
    {
      title: 'Связь',
      key: 'target',
      width: 300,
      render: (_, record) =>
        record.targetFilm ? (
          <div className="list-film">
            <FilmCover
              url={record.targetFilm.posterUrlPreview || record.targetFilm.posterUrl}
              name={record.targetFilm.nameRu}
              size="thumb"
            />
            <div style={{ minWidth: 0 }}>
              <div className="cell-title cell-ellipsis">
                {record.targetFilm.nameRu || record.targetFilm.nameEn || 'Без названия'}
              </div>
              <div className="cell-sub">
                KP {record.targetFilm.kinopoiskId}
                {record.targetFilm.year ? ` · ${record.targetFilm.year}` : ''}
              </div>
              {record.targetFilm.isBlocked && <Tag color="red" style={{ marginTop: 4 }}>заблокирован</Tag>}
            </div>
          </div>
        ) : record.externalUrl ? (
          <Tooltip title={record.externalUrl}>
            <a href={record.externalUrl} target="_blank" rel="noreferrer" className="cell-ellipsis" style={{ display: 'block' }}>
              {record.externalUrl}
            </a>
          </Tooltip>
        ) : (
          <span className="faint">—</span>
        ),
    },
    {
      title: 'Заголовок и описание',
      key: 'text',
      width: 300,
      render: (_, record) => (
        <div style={{ minWidth: 0 }}>
          <div className="cell-title cell-ellipsis">{record.title || '—'}</div>
          {record.description && <div className="cell-sub cell-ellipsis">{record.description}</div>}
        </div>
      ),
    },
    {
      title: 'Priority',
      dataIndex: 'priority',
      key: 'priority',
      width: 90,
      render: (value: number) => <span className="mono">{value}</span>,
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 130,
      fixed: 'right',
      render: (_, record) => (
        <Space size={4}>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(record)} aria-label="Редактировать связь" />
          <Popconfirm
            title="Удалить связь?"
            okText="Удалить"
            cancelText="Отмена"
            okButtonProps={{ danger: true }}
            onConfirm={() => deleteMutation.mutate(record.id)}
          >
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              loading={deleteMutation.isPending && deleteMutation.variables === record.id}
              aria-label="Удалить связь"
            />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      <Space wrap style={{ marginBottom: 14 }}>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
          Добавить связь
        </Button>
        <span className="field-hint" style={{ alignSelf: 'center' }}>
          У связи должен быть заполнен ровно один из вариантов: связанный фильм или внешняя страница.
          Связанные фильмы и внешние страницы сортируются по priority.
        </span>
      </Space>

      <Table<FilmRelation>
        className="card-table"
        rowKey="id"
        columns={columns}
        dataSource={film.relations}
        pagination={false}
        scroll={{ x: 980 }}
        locale={{ emptyText: 'Связанных страниц и фильмов пока нет' }}
      />

      <Modal
        open={modalOpen}
        title={editing ? 'Редактировать связь' : 'Новая связь'}
        okText={editing ? 'Сохранить' : 'Добавить'}
        cancelText="Отмена"
        okButtonProps={{ loading: saveMutation.isPending }}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        width={740}
        destroyOnHidden
      >
        <Form<RelationFormValues>
          form={form}
          layout="vertical"
          onFinish={submit}
          requiredMark={false}
          initialValues={{ relationType: 'related', priority: 100 }}
        >
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                label="Тип связи"
                name="relationType"
                rules={[{ required: true, message: 'Выберите тип связи' }]}
              >
                <Select options={RELATION_TYPE_OPTIONS} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item label="К чему ведёт связь">
                <Radio.Group
                  value={targetMode}
                  optionType="button"
                  buttonStyle="solid"
                  onChange={(event) => {
                    setTargetMode(event.target.value as 'film' | 'external');
                    setSelectedTarget(null);
                    form.setFieldsValue({ targetFilmId: undefined, externalUrl: undefined });
                  }}
                  options={[
                    { value: 'film', label: 'Фильм в каталоге' },
                    { value: 'external', label: 'Внешняя страница' },
                  ]}
                />
              </Form.Item>
            </Col>
            {targetMode === 'film' ? (
              <Col xs={24}>
                <Form.Item
                  label="Связанный фильм"
                  name="targetFilmId"
                  extra="Поиск по названию или kinopoiskId. Фильм нельзя связать с самим собой."
                >
                  <Select
                    showSearch
                    filterOption={false}
                    allowClear
                    loading={targetsQuery.isFetching}
                    placeholder="Начните вводить название или kinopoiskId"
                    options={filmOptions}
                    onSearch={setFilmSearch}
                    onChange={(value: string | undefined) => {
                      const found = targetsQuery.data?.items.find((item) => item.id === value);
                      setSelectedTarget(
                        found
                          ? {
                              id: found.id,
                              kinopoiskId: found.kinopoiskId,
                              nameRu: found.nameRu,
                              nameEn: found.nameEn,
                              nameOriginal: found.nameOriginal,
                              year: found.year,
                              type: found.type,
                              posterUrl: found.posterUrl,
                              posterUrlPreview: found.posterUrlPreview,
                              ratingKinopoisk: found.ratingKinopoisk,
                              isBlocked: found.isBlocked,
                            }
                          : selectedTarget?.id === value
                            ? selectedTarget
                            : null,
                      );
                    }}
                  />
                </Form.Item>
              </Col>
            ) : (
              <Col xs={24}>
                <Form.Item
                  label="URL внешней страницы"
                  name="externalUrl"
                  extra="Например, страница фильма на Кинопоиске или официальный сайт."
                >
                  <Input placeholder="https://www.kinopoisk.ru/film/301/" />
                </Form.Item>
              </Col>
            )}
            <Col xs={24} md={16}>
              <Form.Item label="Заголовок" name="title">
                <Input maxLength={500} placeholder="Необязательный заголовок связи" />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item label="Priority" name="priority" initialValue={100}>
                <InputNumber min={0} max={100000} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item label="Описание" name="description">
                <Input.TextArea rows={2} maxLength={5000} placeholder="Необязательное описание" />
              </Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item
                label="metadata (JSON)"
                name="metadata"
                extra="Необязательно. Произвольные данные связи."
              >
                <Input.TextArea className="json-editor" rows={3} spellCheck={false} placeholder={'{ "source": "editorial" }'} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </>
  );
};
