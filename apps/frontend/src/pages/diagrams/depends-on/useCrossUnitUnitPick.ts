import { useCallback, useEffect, useMemo, useState } from 'react';
import { unitsApi } from '../../../api/units-api';
import { getErrorMessage } from '../../../utils/axios-error';
import { resolveCascadeSelection } from '../cross-unit-depends-on-cascade';
import type { SelectOption } from './feature-version-select-option';

export type CrossUnitUnitPick = {
  readonly unitOptions: ReadonlyArray<SelectOption>;
  readonly pickUnitId: string | null;
  readonly setPickUnitId: (value: string | null) => void;
  readonly error: string | null;
  readonly clearError: () => void;
  readonly setError: (message: string | null) => void;
  readonly reset: () => void;
};

type CrossUnitUnitPickParams = {
  readonly enabled: boolean;
  readonly excludeUnitIds: ReadonlyArray<string>;
  readonly autoSelectSingle: boolean;
};

export const useCrossUnitUnitPick = (params: CrossUnitUnitPickParams): CrossUnitUnitPick => {
  const { enabled, excludeUnitIds, autoSelectSingle } = params;
  const [units, setUnits] = useState<ReadonlyArray<{ readonly id: string; readonly name: string }>>(
    [],
  );
  const [pickUnitId, setPickUnitIdState] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const excluded = useMemo(() => new Set(excludeUnitIds), [excludeUnitIds]);
  const unitOptions = useMemo(
    () => units.map((unit) => ({ value: unit.id, label: unit.name })),
    [units],
  );

  const reset = useCallback(() => {
    setError(null);
    setUnits([]);
    setPickUnitIdState(null);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    if (!enabled) {
      reset();
      return;
    }
    setError(null);
    void unitsApi
      .list()
      .then((data) =>
        setUnits((Array.isArray(data) ? data : []).filter((unit) => !excluded.has(unit.id))),
      )
      .catch((err: unknown) => setError(getErrorMessage(err)));
  }, [enabled, excluded, reset]);

  useEffect(() => {
    if (!enabled || !autoSelectSingle) return;
    setPickUnitIdState((current) => resolveCascadeSelection(unitOptions, current));
  }, [enabled, autoSelectSingle, unitOptions]);

  const setPickUnitId = useCallback((value: string | null) => {
    setPickUnitIdState(value);
  }, []);

  return {
    unitOptions,
    pickUnitId,
    setPickUnitId,
    error,
    clearError,
    setError,
    reset,
  };
};
