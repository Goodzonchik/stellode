import { createContext, useContext, useState, type ReactNode } from 'react';
import type { UnitEntity } from '@stellode/models';
import { CURRENT_UNIT_STORAGE_KEY, readStoredUnit } from './read-stored-unit';

interface UnitContextType {
  unit: UnitEntity | null;
  setUnit: (unit: UnitEntity | null) => void;
}

const UnitContext = createContext<UnitContextType | undefined>(undefined);

export function UnitProvider({ children }: { children: ReactNode }) {
  const [unit, setUnitState] = useState<UnitEntity | null>(() =>
    readStoredUnit(localStorage),
  );

  const setUnit = (newUnit: UnitEntity | null) => {
    setUnitState(newUnit);
    if (newUnit) {
      localStorage.setItem(CURRENT_UNIT_STORAGE_KEY, JSON.stringify(newUnit));
    } else {
      localStorage.removeItem(CURRENT_UNIT_STORAGE_KEY);
    }
  };

  return <UnitContext.Provider value={{ unit, setUnit }}>{children}</UnitContext.Provider>;
}

export function useUnit() {
  const context = useContext(UnitContext);
  if (context === undefined) {
    throw new Error('useUnit must be used within a UnitProvider');
  }
  return context;
}
