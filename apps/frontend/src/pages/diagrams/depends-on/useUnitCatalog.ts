import { useCallback, useEffect, useMemo, useState } from 'react';
import { applicationsApi } from '../../../api/applications-api';
import { featuresApi } from '../../../api/features-api';
import { servicesApi } from '../../../api/services-api';
import type { FeatureCatalogRow } from './features-for-service';
import { toNamedSelectOptions, type SelectOption } from './feature-version-select-option';

export type NamedCatalogRow = {
  readonly id: string;
  readonly name: string;
};

export type UnitCatalog = {
  readonly services: ReadonlyArray<NamedCatalogRow>;
  readonly applications: ReadonlyArray<NamedCatalogRow>;
  readonly features: ReadonlyArray<FeatureCatalogRow>;
  readonly serviceOptions: ReadonlyArray<SelectOption>;
  readonly applicationOptions: ReadonlyArray<SelectOption>;
  readonly loading: boolean;
  readonly error: string | null;
  readonly appendApplication: (application: NamedCatalogRow) => void;
  readonly clearError: () => void;
};

const emptyCatalog = (): Pick<
  UnitCatalog,
  'services' | 'applications' | 'features'
> => ({
  services: [],
  applications: [],
  features: [],
});

export const useUnitCatalog = (
  unitId: string | undefined,
  enabled: boolean,
): UnitCatalog => {
  const [services, setServices] = useState<ReadonlyArray<NamedCatalogRow>>([]);
  const [applications, setApplications] = useState<ReadonlyArray<NamedCatalogRow>>([]);
  const [features, setFeatures] = useState<ReadonlyArray<FeatureCatalogRow>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => setError(null), []);

  const appendApplication = useCallback((application: NamedCatalogRow) => {
    setApplications((previous) => [...previous, application]);
  }, []);

  useEffect(() => {
    if (!enabled || !unitId) {
      const empty = emptyCatalog();
      setServices(empty.services);
      setApplications(empty.applications);
      setFeatures(empty.features);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const empty = emptyCatalog();
    setServices(empty.services);
    setApplications(empty.applications);
    setFeatures(empty.features);
    setLoading(true);
    setError(null);
    void Promise.all([
      servicesApi.list(unitId),
      applicationsApi.list(unitId),
      featuresApi.list<FeatureCatalogRow>(unitId),
    ])
      .then(([servicesData, applicationsData, featuresData]) => {
        if (cancelled) return;
        setServices(Array.isArray(servicesData) ? servicesData : []);
        setApplications(Array.isArray(applicationsData) ? applicationsData : []);
        setFeatures(Array.isArray(featuresData) ? featuresData : []);
      })
      .catch(() => {
        if (cancelled) return;
        setServices(empty.services);
        setApplications(empty.applications);
        setFeatures(empty.features);
        setError('Не удалось загрузить каталог юнита');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, unitId]);

  const serviceOptions = useMemo(() => toNamedSelectOptions(services), [services]);
  const applicationOptions = useMemo(
    () => toNamedSelectOptions(applications),
    [applications],
  );

  return {
    services,
    applications,
    features,
    serviceOptions,
    applicationOptions,
    loading,
    error,
    appendApplication,
    clearError,
  };
};
