import {
  parseVersionStatus,
  VersionStatus,
  type VersionStatus as VersionStatusType,
} from '@stellode/models';

export type FeatureVersionTransitionFilterContext = {
  readonly hasOtherDraft: boolean;
  readonly hasOtherActive: boolean;
  readonly isLatestNonDraft: boolean;
};

export type FeatureVersionTransitionRow = {
  readonly id: string;
  readonly status: string;
  readonly versionNumber?: number | string;
};

const toVersionNumber = (value: number | string | undefined): number => {
  const parsed = Number(value ?? -1);
  return Number.isFinite(parsed) ? parsed : -1;
};

export const buildFeatureVersionTransitionContext = (
  row: FeatureVersionTransitionRow,
  allRows: readonly FeatureVersionTransitionRow[],
): FeatureVersionTransitionFilterContext => {
  const rowStatus = parseVersionStatus(row.status);
  const hasOtherDraft = allRows.some(
    (item) => item.id !== row.id && parseVersionStatus(item.status) === VersionStatus.Draft,
  );
  const hasOtherActive = allRows.some(
    (item) => item.id !== row.id && parseVersionStatus(item.status) === VersionStatus.Active,
  );
  const nonDraftNumbers = allRows
    .filter((item) => parseVersionStatus(item.status) !== VersionStatus.Draft)
    .map((item) => toVersionNumber(item.versionNumber));
  const maxNonDraft = nonDraftNumbers.length === 0 ? -1 : Math.max(...nonDraftNumbers);
  const isLatestNonDraft =
    rowStatus !== null &&
    rowStatus !== VersionStatus.Draft &&
    toVersionNumber(row.versionNumber) === maxNonDraft;
  return { hasOtherDraft, hasOtherActive, isLatestNonDraft };
};

export const filterFeatureVersionTransitionTargets = (
  sourceStatus: VersionStatusType,
  targets: readonly VersionStatusType[],
  context: FeatureVersionTransitionFilterContext,
): VersionStatusType[] =>
  targets.filter((target) => {
    if (sourceStatus === VersionStatus.Active && target === VersionStatus.Draft) {
      return !context.hasOtherDraft;
    }
    if (sourceStatus === VersionStatus.Unactive && target === VersionStatus.Active) {
      return context.isLatestNonDraft && !context.hasOtherActive;
    }
    return true;
  });
