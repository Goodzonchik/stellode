import { EdgeWarningCode, type EdgeWarningDto } from './api/edge';
import { parseVersionStatus, VersionStatus } from './version-status';

type DependsOnStatusWarningRule = {
  readonly from: VersionStatus;
  readonly to: VersionStatus;
  readonly code: EdgeWarningCode;
  readonly message: string;
};

const dependsOnStatusWarningRules: readonly DependsOnStatusWarningRule[] = [
  {
    from: VersionStatus.Active,
    to: VersionStatus.Draft,
    code: EdgeWarningCode.ActiveToDraft,
    message: 'DEPENDS_ON active -> draft should be reviewed (spec §10)',
  },
  {
    from: VersionStatus.Active,
    to: VersionStatus.Deprecated,
    code: EdgeWarningCode.ActiveToDeprecated,
    message: 'DEPENDS_ON active -> deprecated is allowed with warning (spec §10)',
  },
  {
    from: VersionStatus.Deprecated,
    to: VersionStatus.Draft,
    code: EdgeWarningCode.DeprecatedToDraft,
    message: 'DEPENDS_ON deprecated -> draft should be reviewed (spec §10)',
  },
  {
    from: VersionStatus.Deprecated,
    to: VersionStatus.Deprecated,
    code: EdgeWarningCode.DeprecatedToDeprecated,
    message: 'DEPENDS_ON deprecated -> deprecated should be reviewed (spec §10)',
  },
  {
    from: VersionStatus.Active,
    to: VersionStatus.Unactive,
    code: EdgeWarningCode.ActiveToUnactive,
    message: 'DEPENDS_ON active -> unactive is critical warning (spec §10)',
  },
  {
    from: VersionStatus.Deprecated,
    to: VersionStatus.Unactive,
    code: EdgeWarningCode.DeprecatedToUnactive,
    message: 'DEPENDS_ON deprecated -> unactive is critical warning (spec §10)',
  },
];

const findRule = (
  from: VersionStatus,
  to: VersionStatus,
): DependsOnStatusWarningRule | undefined =>
  dependsOnStatusWarningRules.find((rule) => rule.from === from && rule.to === to);

const toWarningDto = (rule: DependsOnStatusWarningRule): EdgeWarningDto => ({
  code: rule.code,
  message: rule.message,
});

export const isDependsOnStatusWarningPair = (
  from: VersionStatus,
  to: VersionStatus,
): boolean => findRule(from, to) !== undefined;

export const buildDependsOnStatusWarnings = (
  sourceStatusRaw: unknown,
  targetStatusRaw: unknown,
): EdgeWarningDto[] => {
  const sourceStatus = parseVersionStatus(sourceStatusRaw);
  const targetStatus = parseVersionStatus(targetStatusRaw);
  if (!sourceStatus || !targetStatus) return [];
  const rule = findRule(sourceStatus, targetStatus);
  return rule ? [toWarningDto(rule)] : [];
};
