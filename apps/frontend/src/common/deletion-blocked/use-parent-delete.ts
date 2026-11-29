import { useCallback, useRef, useState } from 'react';
import type { DeletionBlockingRelation } from './deletion-blocking-relation';
import { parseDeletionBlocked } from './parse-deletion-blocked';

type OpenParentDeleteArgs = {
  readonly id: string;
  readonly label: string;
  readonly warning?: string | null;
};

type UseParentDeleteArgs = {
  readonly remove: (id: string) => Promise<void>;
  readonly onSuccess: () => void;
  readonly onUnexpectedError: (error: unknown) => void;
};

export const useParentDelete = ({
  remove,
  onSuccess,
  onUnexpectedError,
}: UseParentDeleteArgs) => {
  const [open, setOpen] = useState(false);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [entityLabel, setEntityLabel] = useState('');
  const [warning, setWarning] = useState<string | null>(null);
  const [blocking, setBlocking] = useState<readonly DeletionBlockingRelation[] | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const removeRef = useRef(remove);
  const onSuccessRef = useRef(onSuccess);
  const onUnexpectedErrorRef = useRef(onUnexpectedError);
  removeRef.current = remove;
  onSuccessRef.current = onSuccess;
  onUnexpectedErrorRef.current = onUnexpectedError;

  const openDelete = useCallback((args: OpenParentDeleteArgs) => {
    setTargetId(args.id);
    setEntityLabel(args.label);
    setWarning(args.warning ?? null);
    setBlocking(null);
    setOpen(true);
  }, []);

  const closeDelete = useCallback(() => {
    setOpen(false);
    setTargetId(null);
    setEntityLabel('');
    setWarning(null);
    setBlocking(null);
    setConfirmLoading(false);
  }, []);

  const confirmDelete = useCallback(async () => {
    if (targetId === null || blocking !== null) return;
    setConfirmLoading(true);
    try {
      await removeRef.current(targetId);
      closeDelete();
      onSuccessRef.current();
    } catch (error: unknown) {
      const blocked = parseDeletionBlocked(error);
      if (blocked !== null) {
        setBlocking(blocked);
        setConfirmLoading(false);
        return;
      }
      setConfirmLoading(false);
      onUnexpectedErrorRef.current(error);
    }
  }, [blocking, closeDelete, targetId]);

  return {
    open,
    entityLabel,
    warning,
    blocking,
    confirmLoading,
    openDelete,
    closeDelete,
    confirmDelete,
  };
};
