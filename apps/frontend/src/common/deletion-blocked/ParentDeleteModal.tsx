import { Modal } from 'antd';
import type { DeletionBlockingRelation } from './deletion-blocking-relation';
import { formatBlockingRelationLine } from './format-blocking-relation-line';

type ParentDeleteModalProps = {
  readonly open: boolean;
  readonly title: string;
  readonly entityLabel: string;
  readonly warning: string | null;
  readonly blocking: readonly DeletionBlockingRelation[] | null;
  readonly confirmLoading: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
};

export const ParentDeleteModal = ({
  open,
  title,
  entityLabel,
  warning,
  blocking,
  confirmLoading,
  onCancel,
  onConfirm,
}: ParentDeleteModalProps) => {
  const isBlocked = blocking !== null && blocking.length > 0;
  return (
    <Modal
      title={title}
      open={open}
      onCancel={onCancel}
      onOk={onConfirm}
      confirmLoading={confirmLoading}
      okText="Удалить"
      okButtonProps={{ danger: true, disabled: isBlocked }}
      cancelText="Отмена"
      destroyOnHidden
    >
      {isBlocked ? (
        <>
          <p>Нельзя удалить: найдены блокирующие связи{warning ? ` (${warning})` : ''}.</p>
          <ul>
            {blocking.map((row) => (
              <li key={`${row.relationType}-${row.direction}-${row.targetId}-${row.targetName}`}>
                {formatBlockingRelationLine(row)}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p>Удалить «{entityLabel}»?</p>
          {warning ? <p>{warning}</p> : null}
        </>
      )}
    </Modal>
  );
};
