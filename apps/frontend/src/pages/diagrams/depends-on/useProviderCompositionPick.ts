import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collectProviderApplicationsFromUses,
  collectPublicCvOptionsForApplication,
  resolveCascadeSelection,
  type CrossUnitComponentVersionLite,
} from '../cross-unit-depends-on-cascade';
import type { SelectOption } from './feature-version-select-option';

export type ProviderCompositionPick = {
  readonly pickProviderApplicationId: string | null;
  readonly setPickProviderApplicationId: (value: string | null) => void;
  readonly pickTargetCvId: string | null;
  readonly setPickTargetCvId: (value: string | null) => void;
  readonly providerApplicationOptions: ReadonlyArray<SelectOption>;
  readonly publicCvOptions: ReadonlyArray<SelectOption>;
  readonly emptyAppHint: string | null;
  readonly emptyCvHint: string | null;
  readonly reset: () => void;
};

type ProviderCompositionPickParams = {
  readonly composition: ReadonlyArray<CrossUnitComponentVersionLite>;
  readonly featureVersionId: string | null;
  readonly autoSelectSingle: boolean;
};

export const useProviderCompositionPick = (
  params: ProviderCompositionPickParams,
): ProviderCompositionPick => {
  const { composition, featureVersionId, autoSelectSingle } = params;
  const [pickProviderApplicationId, setPickProviderApplicationIdState] = useState<string | null>(
    null,
  );
  const [pickTargetCvId, setPickTargetCvIdState] = useState<string | null>(null);

  const providerApplicationOptions = useMemo(
    () => collectProviderApplicationsFromUses(composition),
    [composition],
  );

  const publicCvOptions = useMemo(
    () => collectPublicCvOptionsForApplication(composition, pickProviderApplicationId),
    [composition, pickProviderApplicationId],
  );

  const reset = useCallback(() => {
    setPickProviderApplicationIdState(null);
    setPickTargetCvIdState(null);
  }, []);

  useEffect(() => {
    if (!featureVersionId) {
      reset();
      return;
    }
    if (!autoSelectSingle) return;
    setPickProviderApplicationIdState((current) =>
      resolveCascadeSelection(providerApplicationOptions, current),
    );
  }, [featureVersionId, providerApplicationOptions, autoSelectSingle, reset]);

  useEffect(() => {
    if (!pickProviderApplicationId) {
      setPickTargetCvIdState(null);
      return;
    }
    if (!autoSelectSingle) return;
    setPickTargetCvIdState((current) => resolveCascadeSelection(publicCvOptions, current));
  }, [pickProviderApplicationId, publicCvOptions, autoSelectSingle]);

  const setPickProviderApplicationId = useCallback((value: string | null) => {
    setPickProviderApplicationIdState(value);
    setPickTargetCvIdState(null);
  }, []);

  const setPickTargetCvId = useCallback((value: string | null) => {
    setPickTargetCvIdState(value);
  }, []);

  const emptyAppHint =
    featureVersionId && providerApplicationOptions.length === 0
      ? 'В выбранной версии фичи нет привязок USES с applicationId.'
      : null;

  const emptyCvHint =
    pickProviderApplicationId && publicCvOptions.length === 0
      ? 'В выбранном приложении нет публичных ComponentVersion со статусом active | deprecated | draft.'
      : null;

  return {
    pickProviderApplicationId,
    setPickProviderApplicationId,
    pickTargetCvId,
    setPickTargetCvId,
    providerApplicationOptions,
    publicCvOptions,
    emptyAppHint,
    emptyCvHint,
    reset,
  };
};
