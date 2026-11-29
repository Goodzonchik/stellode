import type { CrossUnitComponentVersionLite } from '../cross-unit-depends-on-cascade';

export type FeatureVersionLite = {
  readonly id: string;
  readonly version?: unknown;
  readonly status?: string;
  readonly componentVersions?: ReadonlyArray<CrossUnitComponentVersionLite>;
};

export type SelectOption = {
  readonly value: string;
  readonly label: string;
};

export const toFeatureVersionSelectOption = (featureVersion: FeatureVersionLite): SelectOption => ({
  value: featureVersion.id,
  label: `v${String(featureVersion.version ?? '')} (${String(featureVersion.status ?? '')})`,
});

export const toNamedSelectOptions = (
  rows: ReadonlyArray<{ readonly id: string; readonly name: string }>,
): ReadonlyArray<SelectOption> => rows.map((row) => ({ value: row.id, label: row.name }));
