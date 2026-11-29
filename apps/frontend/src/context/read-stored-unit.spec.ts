import { UnitEntityType } from '@stellode/models';
import { CURRENT_UNIT_STORAGE_KEY, readStoredUnit } from './read-stored-unit';

const createMemoryStorage = (initial?: Record<string, string>) => {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key: string): string | null => map.get(key) ?? null,
    removeItem: (key: string): void => {
      map.delete(key);
    },
    setItem: (key: string, value: string): void => {
      map.set(key, value);
    },
    has: (key: string): boolean => map.has(key),
  };
};

describe('readStoredUnit', () => {
  it('returns null when storage is empty', () => {
    expect(readStoredUnit(createMemoryStorage())).toBeNull();
  });

  it('returns entity for valid JSON', () => {
    const storage = createMemoryStorage({
      [CURRENT_UNIT_STORAGE_KEY]: JSON.stringify({
        id: 'u1',
        name: 'Alpha',
        description: 'desc',
      }),
    });
    expect(readStoredUnit(storage)).toEqual({
      id: 'u1',
      name: 'Alpha',
      description: 'desc',
      type: UnitEntityType.Unit,
    });
    expect(storage.has(CURRENT_UNIT_STORAGE_KEY)).toBe(true);
  });

  it('returns null and removes key for invalid JSON', () => {
    const storage = createMemoryStorage({
      [CURRENT_UNIT_STORAGE_KEY]: '{broken',
    });
    expect(readStoredUnit(storage)).toBeNull();
    expect(storage.has(CURRENT_UNIT_STORAGE_KEY)).toBe(false);
  });

  it('returns null and removes key when shape is invalid', () => {
    const storage = createMemoryStorage({
      [CURRENT_UNIT_STORAGE_KEY]: JSON.stringify({ id: 1, name: 'x' }),
    });
    expect(readStoredUnit(storage)).toBeNull();
    expect(storage.has(CURRENT_UNIT_STORAGE_KEY)).toBe(false);
  });
});
