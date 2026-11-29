import { UnitEntityType, type UnitEntity } from '@stellode/models';

export const CURRENT_UNIT_STORAGE_KEY = 'currentUnit';

type StorageLike = {
  readonly getItem: (key: string) => string | null;
  readonly removeItem: (key: string) => void;
};

const isStoredUnitRecord = (
  parsed: object,
): parsed is { id: string; name: string; description?: string } =>
  'id' in parsed &&
  typeof (parsed as { id: unknown }).id === 'string' &&
  'name' in parsed &&
  typeof (parsed as { name: unknown }).name === 'string';

const toUnitEntity = (record: {
  id: string;
  name: string;
  description?: string;
}): UnitEntity => ({
  id: record.id,
  name: record.name,
  ...(record.description !== undefined ? { description: record.description } : {}),
  type: UnitEntityType.Unit,
});

const parseStoredUnit = (raw: string): UnitEntity | null => {
  const parsed: unknown = JSON.parse(raw);
  if (parsed === null || typeof parsed !== 'object') return null;
  if (!isStoredUnitRecord(parsed)) return null;
  return toUnitEntity(parsed);
};

export const readStoredUnit = (storage: StorageLike): UnitEntity | null => {
  const stored = storage.getItem(CURRENT_UNIT_STORAGE_KEY);
  if (stored === null) return null;
  try {
    const unit = parseStoredUnit(stored);
    if (unit === null) storage.removeItem(CURRENT_UNIT_STORAGE_KEY);
    return unit;
  } catch {
    storage.removeItem(CURRENT_UNIT_STORAGE_KEY);
    return null;
  }
};
