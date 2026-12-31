import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation } from '@tanstack/react-query';
import {
  App,
  Button,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  type TableProps,
} from 'antd';
import { useState } from 'react';
import { api, errorMessage } from '../../api/client';
import type { FilmDetail, FilmResource } from '../../api/types';
import { RESOURCE_TYPE_OPTIONS } from '../../filmFields';

interface ResourceFormValues {
  provider: string;
  resourceType: FilmResource['resourceType'];
  title?: string;
  url: string;
  language?: string;
  quality?: string;
  isOfficial: boolean;
  isActive: boolean;
  priority: number;
  metadata?: string;
}

const TYPE_COLORS: Record<FilmResource['resourceType'], string> = {
  stream: 'green',
  page: 'blue',
  trailer: 'purple',
  buy: 'gold',
  rent: 'cyan',
};

export const FilmResourcesTab = ({
  film,
  onChanged,
}: {
  film: FilmDetail;
  onChanged: () => Promise<void> | void;
}) => {
  const { message } = App.useApp();
  const [form] = Form.useForm<ResourceFormValues>();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FilmResource | null>(null);

  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => {
      const url = editing
        ? `/admin/films/${film.id}/resources/${editing.id}`
        : `/admin/films/${film.id}/resources`;
      return editing
        ? api.patch<FilmResource>(url, payload)
        : api.post<FilmResource>(url, payload);
    },
    onSuccess: async () => {
      message.success(editing ? 'Ресурс обновлён' : 'Ресурс добавлен');
      setModalOpen(false);
      setEditing(null);
      await onChanged();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось сохранить ресурс')),
  });

  const deleteMutation = useMutation({
    mutationFn: (resourceId: string) =>
      api.delete<{ deleted: boolean }>(`/admin/films/${film.id}/resources/${resourceId}`),
    onSuccess: async () => {
      message.success('Ресурс удалён');
      await onChanged();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось удалить ресурс')),
  });

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({
      resourceType: 'stream',
      isOfficial: false,
      isActive: true,
      priority: 100,
    });
    setModalOpen(true);
  };

  const openEdit = (resource: FilmResource) => {
    setEditing(resource);
    form.setFieldsValue({
      provider: resource.provider,
      resourceType: resource.resourceType,
      title: resource.title ?? undefined,
      url: resource.url,
      language: resource.language ?? undefined,
      quality: resource.quality ?? undefined,
      isOfficial: resource.isOfficial,
      isActive: resource.isActive,
      priority: resource.priority,
      metadata:
        resource.metadata && Object.keys(resource.metadata).length > 0
          ? JSON.stringify(resource.metadata, null, 2)
          : undefined,
    });
    setModalOpen(true);
  };

  const submit = (values: ResourceFormValues) => {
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
      provider: values.provider.trim(),
      resourceType: values.resourceType,
      title: values.title?.trim() || null,
      url: values.url.trim(),
      language: values.language?.trim() || null,
      quality: values.quality?.trim() || null,
      isOfficial: Boolean(values.isOfficial),
      isActive: Boolean(values.isActive),
      priority: values.priority ?? 100,
      metadata,
    });
  };

  const columns: TableProps<FilmResource>['columns'] = [
    {
      title: 'Провайдер',
      dataIndex: 'provider',
      key: 'provider',
      width: 150,
      render: (value: string) => <strong>{value}</strong>,
    },
    {
      title: 'Тип',
      dataIndex: 'resourceType',
      key: 'resourceType',
      width: 135,
      render: (value: FilmResource['resourceType']) => (
        <Tag color={TYPE_COLORS[value]}>{value}</Tag>
      ),
    },
    {
      title: 'Название и URL',
      key: 'url',
      width: 360,
      render: (_, record) => (
        <div style={{ minWidth: 0 }}>
          <div className="cell-title cell-ellipsis">{record.title || 'Без названия'}</div>
          <Tooltip title={record.url}>
            <a href={record.url} target="_blank" rel="noreferrer" className="cell-sub cell-ellipsis" style={{ display: 'block' }}>
              {record.url}
            </a>
          </Tooltip>
        </div>
      ),
    },
    {
      title: 'Язык / качество',
      key: 'lang',
      width: 150,
      render: (_, record) => (
        <Space size={[4, 4]} wrap>
          {record.language && <Tag>{record.language}</Tag>}
          {record.quality && <Tag color="cyan">{record.quality}</Tag>}
          {!record.language && !record.quality && <span className="faint">—</span>}
        </Space>
      ),
    },
    {
      title: 'Флаги',
      key: 'flags',
      width: 150,
      render: (_, record) => (
        <Space size={[4, 4]} wrap>
          {record.isOfficial && <Tag color="gold">official</Tag>}
          {record.isActive ? <Tag color="green">active</Tag> : <Tag>inactive</Tag>}
        </Space>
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
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(record)} aria-label="Редактировать ресурс" />
          <Popconfirm
            title="Удалить ресурс?"
            description="Публичный API перестанет отдавать эту ссылку."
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
              aria-label="Удалить ресурс"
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
          Добавить ресурс
        </Button>
        <span className="field-hint" style={{ alignSelf: 'center' }}>
          Публичный API отдаёт только isActive=true, отсортированные по priority (по возрастанию).
        </span>
      </Space>

      <Table<FilmResource>
        className="card-table"
        rowKey="id"
        columns={columns}
        dataSource={film.resources}
        pagination={false}
        scroll={{ x: 1050 }}
        locale={{ emptyText: 'Ресурсов для просмотра пока нет' }}
      />

      <Modal
        open={modalOpen}
        title={editing ? 'Редактировать ресурс' : 'Новый ресурс для просмотра'}
        okText={editing ? 'Сохранить' : 'Добавить'}
        cancelText="Отмена"
        okButtonProps={{ loading: saveMutation.isPending }}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        width={720}
        destroyOnHidden
      >
        <Form<ResourceFormValues>
          form={form}
          layout="vertical"
          onFinish={submit}
          requiredMark={false}
          initialValues={{ resourceType: 'stream', isOfficial: false, isActive: true, priority: 100 }}
        >
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                label="Провайдер"
                name="provider"
                rules={[{ required: true, message: 'Укажите провайдера' }]}
              >
                <Input placeholder="kinopoisk_hd, ivi, okko, youtube, torrent…" maxLength={64} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                label="Тип ресурса"
                name="resourceType"
                rules={[{ required: true, message: 'Выберите тип' }]}
              >
                <Select options={RESOURCE_TYPE_OPTIONS} />
              </Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item
                label="URL"
                name="url"
                rules={[
                  { required: true, message: 'Укажите URL' },
                  {
                    pattern: /^(https?:\/\/|magnet:\?)/i,
                    message: 'URL должен начинаться с http(s):// или magnet:?',
                  },
                ]}
              >
                <Input placeholder="https://… или magnet:?…" />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item label="Название" name="title">
                <Input maxLength={500} placeholder="Например, «Смотреть на Иви»" />
              </Form.Item>
            </Col>
            <Col xs={6} md={4}>
              <Form.Item label="Язык" name="language">
                <Input maxLength={32} placeholder="ru" />
              </Form.Item>
            </Col>
            <Col xs={6} md={4}>
              <Form.Item label="Качество" name="quality">
                <Input maxLength={32} placeholder="1080p" />
              </Form.Item>
            </Col>
            <Col xs={6} md={4}>
              <Form.Item label="Priority" name="priority" initialValue={100}>
                <InputNumber min={0} max={100000} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={4}>
              <Form.Item label="Официальный" name="isOfficial" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
            <Col xs={12} md={4}>
              <Form.Item label="Активен" name="isActive" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item
                label="metadata (JSON)"
                name="metadata"
                extra="Необязательно. Произвольные поля провайдера: сезон, озвучка, ограничения и т.п."
              >
                <Input.TextArea className="json-editor" rows={4} spellCheck={false} placeholder={'{ "season": 1 }'} />
              </Form.Item>
            </Col>
          </Row>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Пустые название, язык, качество и metadata сохраняются как NULL.
          </Typography.Text>
        </Form>
      </Modal>
    </>
  );
};
