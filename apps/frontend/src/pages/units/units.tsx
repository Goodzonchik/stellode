import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Form, Input, Modal, Space, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { unitsApi } from '../../api/units-api';
import { ParentDeleteModal } from '../../common/deletion-blocked/ParentDeleteModal';
import { useParentDelete } from '../../common/deletion-blocked/use-parent-delete';
import { LIST_HIGHLIGHT_ROW_CLASS } from '../../common/list-highlight/list-highlight-row-class';
import { useListRowHighlight } from '../../common/list-highlight/use-list-row-highlight';
import { ToastVariant, useToast } from '../../hooks/useToast';
import { useCrudPageFeedback } from '../../hooks/useCrudPageFeedback';
import type { UnitEntity } from '@stellode/models';
import { useUnit } from '../../context/UnitContext';
import { unitDiagramPath } from '../diagrams/spa-diagram-paths';
import './units.css';

export function Units() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { error, setError, clearError, reportFormError, toastError, runListLoad } =
    useCrudPageFeedback();
  const { unit: currentUnit, setUnit } = useUnit();
  const [units, setUnits] = useState<UnitEntity[]>([]);
  const [rowsLoaded, setRowsLoaded] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<UnitEntity | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm<{ name: string; description: string }>();

  const loadUnits = useCallback(async (): Promise<void> => {
    await runListLoad({
      load: () => unitsApi.list(),
      onSuccess: setUnits,
      setRowsLoaded,
      logLabel: 'units',
    });
  }, [runListLoad]);

  const parentDelete = useParentDelete({
    remove: unitsApi.remove,
    onSuccess: () => {
      showToast('Юнит удалён', ToastVariant.Success);
      void loadUnits();
    },
    onUnexpectedError: (err) => toastError(err),
  });

  useEffect(() => {
    void loadUnits();
  }, [loadUnits]);

  useEffect(() => {
    if (!rowsLoaded || !currentUnit) return;
    if (units.some((unit) => unit.id === currentUnit.id)) return;
    setUnit(null);
  }, [rowsLoaded, units, currentUnit, setUnit]);

  const rowIds = useMemo(() => new Set(units.map((unit) => unit.id)), [units]);

  const onHighlightMismatch = useCallback(() => {
    showToast('Юнит не найден', ToastVariant.Warning);
  }, [showToast]);

  const { rowClassName: highlightRowClassName } = useListRowHighlight({
    rowsLoaded,
    rowIds,
    onMismatch: onHighlightMismatch,
  });

  const handleOpenDialog = (unit?: UnitEntity) => {
    setEditingUnit(unit ?? null);
    setIsDialogOpen(true);
    clearError();
  };

  useEffect(() => {
    if (!isDialogOpen) return;
    form.setFieldsValue(
      editingUnit
        ? { name: editingUnit.name || '', description: editingUnit.description || '' }
        : { name: '', description: '' },
    );
  }, [isDialogOpen, editingUnit, form]);

  const handleCloseDialog = () => {
    form.resetFields();
    setIsDialogOpen(false);
    setEditingUnit(null);
    clearError();
  };

  const handleSubmit = async (values: { name: string; description: string }) => {
    if (submitting) return;
    clearError();
    setSubmitting(true);
    try {
      if (editingUnit) {
        await unitsApi.update(editingUnit.id, values);
      } else {
        await unitsApi.create(values);
      }
      handleCloseDialog();
      showToast('Юнит сохранён', ToastVariant.Success);
      loadUnits();
    } catch (err: unknown) {
      reportFormError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetMain = (unit: UnitEntity) => {
    setUnit(unit);
    loadUnits();
  };

  const handleDeleteClick = (unit: UnitEntity) => {
    if (currentUnit !== null && unit.id === currentUnit.id) {
      showToast('Нельзя удалить текущий юнит', ToastVariant.Warning);
      return;
    }
    parentDelete.openDelete({ id: unit.id, label: unit.name || unit.id });
  };

  const mainUnitId = currentUnit?.id;

  const columns: ColumnsType<UnitEntity> = [
    {
      key: 'name',
      title: 'Название',
      render: (_, unit) => (
        <div className="unit-name-cell">
          <span>{unit.name}</span>
          {mainUnitId && unit.id === mainUnitId ? (
            <Tag color="success">Основной</Tag>
          ) : null}
        </div>
      ),
    },
    {
      key: 'description',
      title: 'Описание',
      render: (_, unit) => unit.description || '-',
    },
    {
      key: 'actions',
      title: 'Действия',
      render: (_, unit) => (
        <div className="table-actions">
          {unit.id !== mainUnitId ? (
            <Button htmlType="button" type="primary" onClick={() => handleSetMain(unit)}>
              Сделать основным
            </Button>
          ) : null}
          <Button
            htmlType="button"
            onClick={() => navigate(unitDiagramPath(unit.id))}
          >
            Диаграмма
          </Button>
          <Button htmlType="button" onClick={() => handleOpenDialog(unit)}>
            Изменить
          </Button>
          <Button htmlType="button" danger onClick={() => handleDeleteClick(unit)}>
            Удалить
          </Button>
        </div>
      ),
    },
  ];

  return (
    <section className="table-container">
      <header className="table-header">
        <h1>Юниты</h1>
        <Button htmlType="button" type="primary" onClick={() => handleOpenDialog()}>
          Создать юнит
        </Button>
      </header>

      <Table<UnitEntity>
        columns={columns}
        dataSource={units}
        rowKey={(unit) => unit.id}
        pagination={false}
        rowClassName={(unit) => {
          const classes: string[] = [];
          if (mainUnitId && unit.id === mainUnitId) classes.push(LIST_HIGHLIGHT_ROW_CLASS);
          const highlightClass = highlightRowClassName(unit.id);
          if (highlightClass !== '' && !classes.includes(highlightClass)) {
            classes.push(highlightClass);
          }
          return classes.join(' ');
        }}
      />

      <Modal
        open={isDialogOpen}
        onCancel={handleCloseDialog}
        title={editingUnit ? 'Изменить юнит' : 'Создать юнит'}
        footer={null}
        destroyOnHidden
      >
        {error && (
          <Alert
            type="error"
            title={error}
            showIcon
            className="entity-modal-form__alert"
            closable={{ onClose: () => setError(null) }}
          />
        )}
        <Form form={form} layout="vertical" onFinish={(v) => void handleSubmit(v)}>
          <Form.Item name="name" label="Название" rules={[{ required: true, message: 'Укажите название' }]}>
            <Input
              placeholder="Название юнита"
              allowClear={!editingUnit}
              autoComplete="off"
              disabled={Boolean(editingUnit)}
            />
          </Form.Item>
          <Form.Item name="description" label="Описание">
            <Input.TextArea placeholder="Описание (необязательно)" rows={3} allowClear />
          </Form.Item>
          <Form.Item className="entity-modal-form__footer">
            <Space className="entity-modal-form__actions">
              <Button onClick={handleCloseDialog}>Отмена</Button>
              <Button type="primary" htmlType="submit" loading={submitting}>
                {editingUnit ? 'Сохранить' : 'Создать'}
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      <ParentDeleteModal
        open={parentDelete.open}
        title="Удалить юнит"
        entityLabel={parentDelete.entityLabel}
        warning={parentDelete.warning}
        blocking={parentDelete.blocking}
        confirmLoading={parentDelete.confirmLoading}
        onCancel={parentDelete.closeDelete}
        onConfirm={() => void parentDelete.confirmDelete()}
      />
    </section>
  );
}
