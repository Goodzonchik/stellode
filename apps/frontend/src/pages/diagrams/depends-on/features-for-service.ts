export type FeatureCatalogRow = {
  readonly id: string;
  readonly name: string;
  readonly services?: ReadonlyArray<{ readonly id: string }>;
};

export const featuresForService = (
  features: ReadonlyArray<FeatureCatalogRow>,
  serviceId: string | undefined,
): ReadonlyArray<FeatureCatalogRow> => {
  if (!serviceId) return [];
  return features.filter((feature) =>
    (feature.services ?? []).some((service) => service.id === serviceId),
  );
};
