import { useEffect, useMemo, useState } from 'react';
import { featureVersionsApi } from '../../../api/feature-versions-api';
import {
  toFeatureVersionSelectOption,
  type FeatureVersionLite,
  type SelectOption,
} from './feature-version-select-option';

export type FeatureVersionsState = {
  readonly featureVersions: ReadonlyArray<FeatureVersionLite>;
  readonly fvOptions: ReadonlyArray<SelectOption>;
};

export const useFeatureVersions = (
  featureId: string | null | undefined,
  enabled: boolean,
): FeatureVersionsState => {
  const [featureVersions, setFeatureVersions] = useState<ReadonlyArray<FeatureVersionLite>>(
    [],
  );

  useEffect(() => {
    if (!enabled || !featureId) {
      setFeatureVersions([]);
      return;
    }
    let cancelled = false;
    setFeatureVersions([]);
    void featureVersionsApi
      .list<FeatureVersionLite>(featureId)
      .then((data) => {
        if (!cancelled) setFeatureVersions(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setFeatureVersions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, featureId]);

  const fvOptions = useMemo(
    () => featureVersions.map(toFeatureVersionSelectOption),
    [featureVersions],
  );

  return { featureVersions, fvOptions };
};
