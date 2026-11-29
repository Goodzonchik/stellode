import { useCallback, useEffect, useMemo, useState } from 'react';
import { resolveCascadeSelection } from '../cross-unit-depends-on-cascade';
import { featuresForService, type FeatureCatalogRow } from './features-for-service';
import { toNamedSelectOptions, type SelectOption } from './feature-version-select-option';
import { useFeatureVersions } from './useFeatureVersions';
import type { NamedCatalogRow } from './useUnitCatalog';

export type ServiceFeatureVersionCascade = {
  readonly serviceId: string | null;
  readonly featureId: string | null;
  readonly featureVersionId: string | null;
  readonly setServiceId: (value: string | null) => void;
  readonly setFeatureId: (value: string | null) => void;
  readonly setFeatureVersionId: (value: string | null) => void;
  readonly serviceOptions: ReadonlyArray<SelectOption>;
  readonly featureOptions: ReadonlyArray<SelectOption>;
  readonly fvOptions: ReadonlyArray<SelectOption>;
  readonly featureVersions: ReturnType<typeof useFeatureVersions>['featureVersions'];
  readonly reset: () => void;
};

type CascadeParams = {
  readonly enabled: boolean;
  readonly services: ReadonlyArray<NamedCatalogRow>;
  readonly features: ReadonlyArray<FeatureCatalogRow>;
  readonly autoSelectSingle: boolean;
  readonly resetKey?: string | null;
};

export const useServiceFeatureVersionCascade = (
  params: CascadeParams,
): ServiceFeatureVersionCascade => {
  const { enabled, services, features, autoSelectSingle, resetKey } = params;
  const [serviceId, setServiceIdState] = useState<string | null>(null);
  const [featureId, setFeatureIdState] = useState<string | null>(null);
  const [featureVersionId, setFeatureVersionIdState] = useState<string | null>(null);

  const serviceOptions = useMemo(() => toNamedSelectOptions(services), [services]);
  const featureOptions = useMemo(
    () => toNamedSelectOptions(featuresForService(features, serviceId ?? undefined)),
    [features, serviceId],
  );

  const { featureVersions, fvOptions } = useFeatureVersions(featureId, enabled);

  const reset = useCallback(() => {
    setServiceIdState(null);
    setFeatureIdState(null);
    setFeatureVersionIdState(null);
  }, []);

  useEffect(() => {
    if (!enabled) reset();
  }, [enabled, reset]);

  useEffect(() => {
    reset();
  }, [resetKey, reset]);

  useEffect(() => {
    if (!enabled || !autoSelectSingle) return;
    setServiceIdState((current) => resolveCascadeSelection(serviceOptions, current));
  }, [enabled, autoSelectSingle, serviceOptions]);

  useEffect(() => {
    if (!enabled || !autoSelectSingle || !serviceId) return;
    setFeatureIdState((current) => resolveCascadeSelection(featureOptions, current));
  }, [enabled, autoSelectSingle, serviceId, featureOptions]);

  useEffect(() => {
    if (!enabled || !autoSelectSingle || !featureId) return;
    setFeatureVersionIdState((current) => resolveCascadeSelection(fvOptions, current));
  }, [enabled, autoSelectSingle, featureId, fvOptions]);

  const setServiceId = useCallback((value: string | null) => {
    setServiceIdState(value);
    setFeatureIdState(null);
    setFeatureVersionIdState(null);
  }, []);

  const setFeatureId = useCallback((value: string | null) => {
    setFeatureIdState(value);
    setFeatureVersionIdState(null);
  }, []);

  const setFeatureVersionId = useCallback((value: string | null) => {
    setFeatureVersionIdState(value);
  }, []);

  return {
    serviceId,
    featureId,
    featureVersionId,
    setServiceId,
    setFeatureId,
    setFeatureVersionId,
    serviceOptions,
    featureOptions,
    fvOptions,
    featureVersions,
    reset,
  };
};
