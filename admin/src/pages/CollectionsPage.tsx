import {
  DeleteOutlined,
  EditOutlined,
  FolderOpenOutlined,
  HolderOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  App,
  Button,
  Checkbox,
  Drawer,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Skeleton,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
  type TableProps,
} from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { api, errorMessage } from '../api/client';
import type {
  CollectionDetail,
  CollectionItem,
  CollectionSummary,
  FilmAdminListItem,
  Paginated,
} from '../api/types';
import { ErrorPanel, FilmCover, PageHead } from '../components/ui';
import { formatDateTime, formatNumber } from '../utils/format';
import { normalizeKinopoiskSearch } from '../utils/kinopoisk';

interface CollectionFormValues {
  title: string;
  description?: string;
  isPublic: boolean;
}

const CollectionFormModal = ({
  open,
  editing,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: { id: string; title: string; description: string | null; isPublic: boolean } | null;
  onClose: () => void;
  onSaved: (collection: CollectionDetail) => void;
}) => {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<CollectionFormValues>();

  useEffect(() => {
    if (open) {
      form.setFieldsValue({
        title: editing?.title ?? '',
        description: editing?.description ?? '',
        isPublic: editing?.isPublic ?? false,
      });
    }
  }, [open, editing, form]);

  const mutation = useMutation({
    mutationFn: (values: CollectionFormValues) =>
      editing
        ? api.patch<CollectionDetail>(`/admin/collections/${editing.id}`, {
            title: values.title.trim(),
            description: values.description?.trim() || null,
            isPublic: values.isPublic,
          })
        : api.post<CollectionDetail>('/admin/collections', {
            title: values.title.trim(),
            description: values.description?.trim() || null,
            isPublic: values.isPublic,
          }),
    onSuccess: async (data) => {
      message.success(editing ? 'Подборка обновлена' : 'Подборка создана');
      await queryClient.invalidateQueries({ queryKey: ['admin-collections'] });
      if (editing) await queryClient.invalidateQueries({ queryKey: ['collection', editing.id] });
      onSaved(data);
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось сохранить подборку')),
  });

  return (
    <Modal
      open={open}
      title={editing ? 'Редактировать подборку' : 'Новая подборка'}
      okText={editing ? 'Сохранить' : 'Создать'}
      cancelText="Отмена"
      okButtonProps={{ loading: mutation.isPending }}
      onCancel={onClose}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      <Form<CollectionFormValues>
        form={form}
        layout="vertical"
        requiredMark={false}
        initialValues={{ isPublic: false }}
        onFinish={(values) => mutation.mutate(values)}
      >
        <Form.Item
          label="Название"
          name="title"
          rules={[
            { required: true, message: 'Укажите название' },
            { max: 200, message: 'Не длиннее 200 символов' },
          ]}
        >
          <Input placeholder="Например, «Классика научной фантастики»" maxLength={200} showCount />
        </Form.Item>
        <Form.Item label="Описание" name="description">
          <Input.TextArea rows={4} maxLength={5000} showCount placeholder="Необязательное описание" />
        </Form.Item>
        <Form.Item
          label="Публичная"
          name="isPublic"
          valuePropName="checked"
          extra="Публичные подборки отдаются клиентам через GET /api/v1/collections; фильм, попавший в блокировку, скрывается из выдачи."
        >
          <Switch />
        </Form.Item>
      </Form>
    </Modal>
  );
};

const SortableCollectionItem = ({
  item,
  index,
  onRemove,
  removing,
}: {
  item: CollectionItem;
  index: number;
  onRemove: (item: CollectionItem) => void;
  removing: boolean;
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  });
  const style = { transform: CSS.Transform.toString(transform), transition };
  return (
    <div ref={setNodeRef} style={style} className={`sortable-item${isDragging ? ' dragging' : ''}`}>
      <span
        className="drag-handle"
        aria-label={`Перетащить ${item.film.nameRu || 'фильм'}`}
        {...attributes}
        {...listeners}
      >
        <HolderOutlined />
      </span>
      <span className="item-order">#{index + 1}</span>
      <FilmCover
        url={item.film.posterUrlPreview || item.film.posterUrl}
        name={item.film.nameRu}
        size="thumb"
      />
      <div className="sortable-item-main">
        <div className="cell-title cell-ellipsis">
          {item.film.nameRu || item.film.nameEn || item.film.nameOriginal || 'Без названия'}
        </div>
        <div className="cell-sub">
          <span className="mono">KP {item.film.kinopoiskId}</span>
          {item.film.year ? ` · ${item.film.year}` : ''}
          {item.film.type ? ` · ${item.film.type}` : ''}
        </div>
      </div>
      {item.film.isBlocked && <Tag color="red">заблокирован</Tag>}
      <Button
        size="small"
        danger
        icon={<DeleteOutlined />}
        loading={removing}
        onClick={() => onRemove(item)}
        aria-label="Убрать фильм из подборки"
      />
    </div>
  );
};

const CollectionDrawer = ({
  collectionId,
  onClose,
  onEdit,
}: {
  collectionId: string | null;
  onClose: () => void;
  onEdit: (collection: CollectionDetail) => void;
}) => {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [ordered, setOrdered] = useState<CollectionItem[]>([]);
  const [filmSearch, setFilmSearch] = useState('');
  const [exactFilmSearch, setExactFilmSearch] = useState(false);
  const [selectedFilmId, setSelectedFilmId] = useState<string | undefined>();

  const collectionQuery = useQuery<CollectionDetail>({
    queryKey: ['collection', collectionId],
    queryFn: () => api.get<CollectionDetail>(`/admin/collections/${collectionId}`),
    enabled: Boolean(collectionId),
  });

  const filmsQuery = useQuery<Paginated<FilmAdminListItem>>({
    queryKey: ['collection-film-search', filmSearch, exactFilmSearch],
    queryFn: () =>
      api.get<Paginated<FilmAdminListItem>>('/admin/films', {
        params: {
          q: filmSearch.trim() || undefined,
          exact: exactFilmSearch || undefined,
          page: 1,
          limit: 25,
        },
      }),
    enabled: Boolean(collectionId),
  });

  const collection = collectionQuery.data;

  useEffect(() => {
    setOrdered(collection?.items ?? []);
  }, [collection]);

  useEffect(() => {
    setFilmSearch('');
    setExactFilmSearch(false);
    setSelectedFilmId(undefined);
  }, [collectionId]);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['collection', collectionId] }),
      queryClient.invalidateQueries({ queryKey: ['collection-film-search'] }),
    ]);
  };

  const reorderMutation = useMutation({
    mutationFn: (filmIds: string[]) =>
      api.put<CollectionDetail>(`/admin/collections/${collectionId}/order`, { filmIds }),
    onSuccess: async () => {
      message.success('Порядок сохранён');
      await invalidate();
    },
    onError: async (error) => {
      message.error(errorMessage(error, 'Не удалось сохранить порядок'));
      await invalidate();
    },
  });

  const addMutation = useMutation({
    mutationFn: (filmId: string) =>
      api.post<CollectionDetail>(`/admin/collections/${collectionId}/items`, { filmId }),
    onSuccess: async () => {
      message.success('Фильм добавлен в подборку');
      setSelectedFilmId(undefined);
      setFilmSearch('');
      await invalidate();
    },
    onError: (error) => {
      message.error(errorMessage(error, 'Не удалось добавить фильм'));
      setSelectedFilmId(undefined);
    },
  });

  const removeMutation = useMutation({
    mutationFn: (itemId: string) =>
      api.delete<CollectionDetail>(`/admin/collections/${collectionId}/items/${itemId}`),
    onSuccess: async () => {
      message.success('Фильм убран из подборки');
      await invalidate();
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось убрать фильм')),
  });

  const publicMutation = useMutation({
    mutationFn: (isPublic: boolean) =>
      api.patch<CollectionDetail>(`/admin/collections/${collectionId}`, { isPublic }),
    onSuccess: async (_, isPublic) => {
      message.success(isPublic ? 'Подборка опубликована' : 'Подборка скрыта из публичного API');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['collection', collectionId] }),
        queryClient.invalidateQueries({ queryKey: ['admin-collections'] }),
      ]);
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось изменить публичность')),
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = ordered.findIndex((item) => item.id === active.id);
    const newIndex = ordered.findIndex((item) => item.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(ordered, oldIndex, newIndex);
    setOrdered(next);
    reorderMutation.mutate(next.map((item) => item.film.id));
  };

  const existingFilmIds = useMemo(() => new Set(ordered.map((item) => item.film.id)), [ordered]);
  const filmOptions = (filmsQuery.data?.items ?? [])
    .filter((film) => !existingFilmIds.has(film.id))
    .map((film) => ({
      value: film.id,
      label: `${film.nameRu || film.nameEn || film.nameOriginal || 'Без названия'} · KP ${film.kinopoiskId}${
        film.isBlocked ? ' · заблокирован' : ''
      }`,
    }));

  return (
    <Drawer
      open={Boolean(collectionId)}
      width={640}
      onClose={onClose}
      title={collection ? `Подборка · ${collection.title}` : 'Подборка'}
      extra={
        collection && (
          <Button icon={<EditOutlined />} onClick={() => onEdit(collection)}>
            Редактировать
          </Button>
        )
      }
      destroyOnHidden
    >
      {collectionQuery.isLoading ? (
        <Skeleton active paragraph={{ rows: 10 }} />
      ) : collectionQuery.isError ? (
        <ErrorPanel error={collectionQuery.error} onRetry={() => void collectionQuery.refetch()} />
      ) : collection ? (
        <>
          <Space wrap style={{ marginBottom: 12 }}>
            {collection.isPublic ? <Tag color="green">Публичная</Tag> : <Tag>Приватная</Tag>}
            <Tag>{collection.items.length} фильмов</Tag>
            {collection.creator && <span className="muted">Автор: {collection.creator.nickname}</span>}
            <span className="faint">Обновлена {formatDateTime(collection.updatedAt)}</span>
          </Space>

          {collection.description && (
            <Typography.Paragraph type="secondary" style={{ marginBottom: 14 }}>
              {collection.description}
            </Typography.Paragraph>
          )}

          <Space wrap style={{ marginBottom: 18 }}>
            <span className="muted">Публичность</span>
            <Switch
              checked={collection.isPublic}
              loading={publicMutation.isPending}
              onChange={(checked) => publicMutation.mutate(checked)}
            />
          </Space>

          <div className="tab-section-title">Добавить фильм</div>
          <Select
            showSearch
            allowClear
            filterOption={false}
            value={selectedFilmId}
            loading={filmsQuery.isFetching}
            placeholder="Название, kinopoiskId или ссылка Кинопоиска"
            options={filmOptions}
            onSearch={(value) => setFilmSearch(normalizeKinopoiskSearch(value))}
            onSelect={(value: string) => {
              setSelectedFilmId(value);
              addMutation.mutate(value);
            }}
            style={{ width: '100%' }}
          />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              marginTop: 8,
              marginBottom: 18,
            }}
          >
            <Checkbox
              checked={exactFilmSearch}
              onChange={(event) => {
                setExactFilmSearch(event.target.checked);
                setSelectedFilmId(undefined);
              }}
              title="Искать точное совпадение названия. Ссылка Кинопоиска и числовой ID всегда ищутся по kinopoiskId"
            >
              Точное совпадение
            </Checkbox>
            <span className="field-hint">
              Ссылка Кинопоиска распознаётся автоматически — ID извлекается из неё
            </span>
          </div>

          <div className="tab-section-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Фильмы в подборке</span>
            <span className="field-hint" style={{ fontWeight: 400 }}>
              Перетаскивайте за ручку — порядок сохраняется сразу
            </span>
          </div>

          {ordered.length === 0 ? (
            <Empty description="В подборке пока нет фильмов" />
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={ordered.map((item) => item.id)} strategy={verticalListSortingStrategy}>
                {ordered.map((item, index) => (
                  <SortableCollectionItem
                    item={item}
                    index={index}
                    key={item.id}
                    removing={removeMutation.isPending && removeMutation.variables === item.id}
                    onRemove={(entry) => removeMutation.mutate(entry.id)}
                  />
                ))}
              </SortableContext>
            </DndContext>
          )}
        </>
      ) : null}
    </Drawer>
  );
};

export const CollectionsPage = () => {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [openId, setOpenId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<{
    id: string;
    title: string;
    description: string | null;
    isPublic: boolean;
  } | null>(null);

  const query = useQuery<Paginated<CollectionSummary>>({
    queryKey: ['admin-collections', { q, page, limit }],
    queryFn: () =>
      api.get<Paginated<CollectionSummary>>('/admin/collections', {
        params: { q: q || undefined, page, limit },
      }),
  });

  const publicMutation = useMutation({
    mutationFn: ({ id, isPublic }: { id: string; isPublic: boolean }) =>
      api.patch<CollectionDetail>(`/admin/collections/${id}`, { isPublic }),
    onSuccess: async (_, variables) => {
      message.success(variables.isPublic ? 'Подборка опубликована' : 'Подборка скрыта из публичного API');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-collections'] }),
        queryClient.invalidateQueries({ queryKey: ['collection', variables.id] }),
      ]);
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось изменить публичность')),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/admin/collections/${id}`),
    onSuccess: async () => {
      message.success('Подборка удалена');
      await queryClient.invalidateQueries({ queryKey: ['admin-collections'] });
    },
    onError: (error) => message.error(errorMessage(error, 'Не удалось удалить подборку')),
  });

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (collection: { id: string; title: string; description: string | null; isPublic: boolean }) => {
    setEditing(collection);
    setFormOpen(true);
  };

  const columns: TableProps<CollectionSummary>['columns'] = [
    {
      title: 'Подборка',
      key: 'title',
      width: 360,
      render: (_, record) => (
        <div>
          <div className="cell-title">{record.title}</div>
          <div className="cell-sub cell-ellipsis">{record.description || 'Без описания'}</div>
        </div>
      ),
    },
    {
      title: 'Публичность',
      key: 'isPublic',
      width: 150,
      render: (_, record) => (
        <Space>
          <Switch
            size="small"
            checked={record.isPublic}
            loading={publicMutation.isPending && publicMutation.variables?.id === record.id}
            onChange={(checked) => publicMutation.mutate({ id: record.id, isPublic: checked })}
          />
          <span className="muted">{record.isPublic ? 'публичная' : 'приватная'}</span>
        </Space>
      ),
    },
    {
      title: 'Фильмов',
      dataIndex: 'itemCount',
      key: 'itemCount',
      width: 90,
      render: (value: number) => formatNumber(value),
    },
    {
      title: 'Автор',
      key: 'creator',
      width: 200,
      render: (_, record) =>
        record.creator ? (
          <span className="muted">{record.creator.nickname || record.creator.email}</span>
        ) : (
          <span className="faint">—</span>
        ),
    },
    {
      title: 'Обновлена',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 165,
      render: (value: string) => <span className="muted">{formatDateTime(value)}</span>,
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 230,
      fixed: 'right',
      render: (_, record) => (
        <Space size={4}>
          <Button size="small" icon={<FolderOpenOutlined />} onClick={() => setOpenId(record.id)}>
            Открыть
          </Button>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(record)} aria-label="Редактировать подборку" />
          <Popconfirm
            title="Удалить подборку?"
            description="Фильмы останутся в каталоге; удалятся только связи с подборкой."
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
              aria-label="Удалить подборку"
            />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      <PageHead
        kicker="Контент"
        title="Подборки"
        description="Тематические коллекции фильмов. Публичные подборки доступны клиентам через GET /api/v1/collections; порядок фильмов меняется drag-n-drop и хранится в position."
        actions={
          <>
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              Создать подборку
            </Button>
            <Button icon={<ReloadOutlined />} loading={query.isFetching} onClick={() => void query.refetch()}>
              Обновить
            </Button>
          </>
        }
      />

      {query.isError && <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />}

      <div className="filter-bar">
        <Input.Search
          allowClear
          prefix={<SearchOutlined className="muted" />}
          placeholder="Поиск по названию подборки"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          onSearch={(value) => {
            setQ(value.trim());
            setPage(1);
          }}
          style={{ maxWidth: 360 }}
        />
        <span style={{ flex: 1 }} />
        <span className="faint" style={{ fontSize: 12 }}>
          Найдено: {formatNumber(query.data?.total)}
        </span>
      </div>

      <Table<CollectionSummary>
        className="card-table"
        rowKey="id"
        columns={columns}
        dataSource={query.data?.items ?? []}
        loading={query.isLoading}
        scroll={{ x: 1150 }}
        pagination={{
          current: page,
          pageSize: limit,
          total: query.data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50],
          showTotal: (total) => `Всего подборок: ${total}`,
          onChange: (nextPage, nextLimit) => {
            setPage(nextPage);
            setLimit(nextLimit);
          },
        }}
      />

      <CollectionFormModal
        open={formOpen}
        editing={editing}
        onClose={() => setFormOpen(false)}
        onSaved={(collection) => {
          setFormOpen(false);
          setOpenId(collection.id);
        }}
      />
      <CollectionDrawer
        collectionId={openId}
        onClose={() => setOpenId(null)}
        onEdit={(collection) => openEdit(collection)}
      />
    </>
  );
};
