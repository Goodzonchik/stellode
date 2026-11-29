import type { ReactNode } from 'react';
import { Alert, Button, Modal, Space } from 'antd';

export type DependsOnModalShellProps = {
  readonly open: boolean;
  readonly title: string;
  readonly error: string | null;
  readonly onClearError: () => void;
  readonly onCancel: () => void;
  readonly submitLabel?: string;
  readonly submitDisabled?: boolean;
  readonly submitLoading?: boolean;
  readonly onSubmit?: () => void;
  readonly submitHtmlType?: 'button' | 'submit';
  readonly width?: number;
  readonly children: ReactNode;
  readonly hideFooter?: boolean;
};

export function DependsOnModalShell({
  open,
  title,
  error,
  onClearError,
  onCancel,
  submitLabel = 'Создать',
  submitDisabled = false,
  submitLoading = false,
  onSubmit,
  submitHtmlType = 'button',
  width,
  children,
  hideFooter = false,
}: DependsOnModalShellProps) {
  return (
    <Modal
      open={open}
      onCancel={onCancel}
      title={title}
      footer={null}
      destroyOnHidden
      width={width}
    >
      {error ? (
        <Alert
          type="error"
          title={error}
          showIcon
          className="entity-modal-form__alert"
          closable={{ onClose: onClearError }}
        />
      ) : null}
      {children}
      {hideFooter ? null : (
        <div className="entity-modal-form__footer">
          <Space className="entity-modal-form__actions">
            <Button onClick={onCancel} disabled={submitLoading}>
              Отмена
            </Button>
            <Button
              type="primary"
              htmlType={submitHtmlType}
              disabled={submitDisabled}
              loading={submitLoading}
              onClick={onSubmit}
            >
              {submitLabel}
            </Button>
          </Space>
        </div>
      )}
    </Modal>
  );
}
