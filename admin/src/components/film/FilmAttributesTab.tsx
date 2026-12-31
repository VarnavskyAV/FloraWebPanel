import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation } from '@tanstack/react-query';
import {
  App,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Space,
  Table,
  Typography,
  type TableProps,
} from 'antd';
import { useState } from 'react';
import { api, errorMessage } from '../../api/client';
import type { FilmAttribute, FilmDetail } from '../../api/types';
import { formatDateTime, formatJsonPreview } from '../../utils/format';

interface AttributeFormValues {
  key: string;
  value: string;
}

const KEY_PATTERN = /^[A-Za-z0-9_.:-]{1,100}$/;

export const FilmAttributesTab = ({
  film,
  onChanged,
}: {
  film: FilmDetail;
  onChanged: () => Promise<void> | void;
}) => {
  const { message } = App.useApp();
  const [form] = Form.useForm<AttributeFormValues>();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FilmAttribute | null>(null);

  const saveMutation = useMutation({
    mutationFn: ({ key, value }: { key: string; value: unknown }) =>
      api.put<FilmAttribute>(
        `/admin/films/${film.id}/attributes/${encodeURIComponent(key)}`,
        { value },
      ),
    onSuccess: async () => {
      message.success(editing ? 'Атрибут обновлён' : 'Атрибут добавлен');
      setModalOpen(false);
      setEditing(null);
      await onChanged();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось сохранить атрибут')),
  });

  const deleteMutation = useMutation({
    mutationFn: (key: string) =>
      api.delete<{ deleted: boolean }>(`/admin/films/${film.id}/attributes/${encodeURIComponent(key)}`),
    onSuccess: async () => {
      message.success('Атрибут удалён');
      await onChanged();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось удалить атрибут')),
  });

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ key: '', value: '' });
    setModalOpen(true);
  };

  const openEdit = (attribute: FilmAttribute) => {
    setEditing(attribute);
    form.setFieldsValue({
      key: attribute.key,
      value: attribute.value === undefined ? 'null' : JSON.stringify(attribute.value, null, 2),
    });
    setModalOpen(true);
  };

  const submit = (values: AttributeFormValues) => {
    const key = values.key.trim();
    if (!KEY_PATTERN.test(key)) {
      message.error('Ключ должен соответствовать /^[A-Za-z0-9_.:-]{1,100}$/');
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(values.value);
    } catch (error) {
      message.error(`Значение не является корректным JSON: ${errorMessage(error)}`);
      return;
    }
    saveMutation.mutate({ key, value: parsed });
  };

  const columns: TableProps<FilmAttribute>['columns'] = [
    {
      title: 'Ключ',
      dataIndex: 'key',
      key: 'key',
      width: 230,
      render: (value: string) => (
        <Typography.Text code copyable>
          {value}
        </Typography.Text>
      ),
    },
    {
      title: 'Значение (JSONB)',
      key: 'value',
      render: (_, record) => (
        <Typography.Text className="mono" style={{ fontSize: 12, color: '#c8ded6' }}>
          {formatJsonPreview(record.value, 140)}
        </Typography.Text>
      ),
    },
    {
      title: 'Обновлён',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 170,
      render: (value: string) => <span className="muted">{formatDateTime(value)}</span>,
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 130,
      fixed: 'right',
      render: (_, record) => (
        <Space size={4}>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(record)} aria-label="Редактировать атрибут" />
          <Popconfirm
            title="Удалить атрибут?"
            okText="Удалить"
            cancelText="Отмена"
            okButtonProps={{ danger: true }}
            onConfirm={() => deleteMutation.mutate(record.key)}
          >
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              loading={deleteMutation.isPending && deleteMutation.variables === record.key}
              aria-label="Удалить атрибут"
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
          Добавить атрибут
        </Button>
        <span className="field-hint" style={{ alignSelf: 'center' }}>
          film_attributes — расширение карточки: любые дополнительные поля в формате key → JSONB.
          Они не входят в стабильную публичную схему фильма.
        </span>
      </Space>

      <Table<FilmAttribute>
        className="card-table"
        rowKey="id"
        columns={columns}
        dataSource={film.attributes}
        pagination={false}
        scroll={{ x: 820 }}
        locale={{ emptyText: 'Дополнительных атрибутов пока нет' }}
      />

      <Modal
        open={modalOpen}
        title={editing ? `Атрибут «${editing.key}»` : 'Новый дополнительный атрибут'}
        okText={editing ? 'Сохранить' : 'Добавить'}
        cancelText="Отмена"
        okButtonProps={{ loading: saveMutation.isPending }}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        width={640}
        destroyOnHidden
      >
        <Form<AttributeFormValues> form={form} layout="vertical" onFinish={submit} requiredMark={false}>
          <Form.Item
            label="Ключ"
            name="key"
            extra="Латиница, цифры, _, ., : и дефис; до 100 символов."
          >
            <Input disabled={Boolean(editing)} placeholder="editorial.score" maxLength={100} />
          </Form.Item>
          <Form.Item
            label="Значение — любой корректный JSON"
            name="value"
            extra="Объект, массив, строка, число, boolean или null."
          >
            <Input.TextArea className="json-editor" rows={7} spellCheck={false} placeholder={'{ "score": 9.5 }'} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};
