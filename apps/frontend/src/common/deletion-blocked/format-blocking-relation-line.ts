import type { DeletionBlockingRelation } from './deletion-blocking-relation';

const directionLabel = (direction: DeletionBlockingRelation['direction']): string =>
  direction === 'incoming' ? 'входящая' : 'исходящая';

export const formatBlockingRelationLine = (row: DeletionBlockingRelation): string => {
  const target = row.targetName || row.targetId || '—';
  return `${row.relationType} (${directionLabel(row.direction)}) → ${row.targetKind}: ${target}`;
};
