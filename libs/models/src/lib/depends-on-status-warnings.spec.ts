import { EdgeWarningCode, VersionStatus } from './index';
import {
  buildDependsOnStatusWarnings,
  isDependsOnStatusWarningPair,
} from './depends-on-status-warnings';

describe('isDependsOnStatusWarningPair', () => {
  it('returns true for warning pairs', () => {
    expect(isDependsOnStatusWarningPair(VersionStatus.Active, VersionStatus.Draft)).toBe(true);
    expect(isDependsOnStatusWarningPair(VersionStatus.Active, VersionStatus.Deprecated)).toBe(
      true,
    );
    expect(isDependsOnStatusWarningPair(VersionStatus.Deprecated, VersionStatus.Draft)).toBe(
      true,
    );
    expect(
      isDependsOnStatusWarningPair(VersionStatus.Deprecated, VersionStatus.Deprecated),
    ).toBe(true);
    expect(isDependsOnStatusWarningPair(VersionStatus.Active, VersionStatus.Unactive)).toBe(
      true,
    );
    expect(isDependsOnStatusWarningPair(VersionStatus.Deprecated, VersionStatus.Unactive)).toBe(
      true,
    );
  });

  it('returns false for non-warning pairs', () => {
    expect(isDependsOnStatusWarningPair(VersionStatus.Active, VersionStatus.Active)).toBe(false);
    expect(isDependsOnStatusWarningPair(VersionStatus.Draft, VersionStatus.Active)).toBe(false);
    expect(isDependsOnStatusWarningPair(VersionStatus.Unactive, VersionStatus.Active)).toBe(
      false,
    );
  });
});

describe('buildDependsOnStatusWarnings', () => {
  it('returns empty for unknown statuses', () => {
    expect(buildDependsOnStatusWarnings('x', 'y')).toEqual([]);
  });

  it('returns empty for non-warning pair', () => {
    expect(buildDependsOnStatusWarnings('active', 'active')).toEqual([]);
  });

  it.each([
    ['active', 'draft', EdgeWarningCode.ActiveToDraft],
    ['active', 'deprecated', EdgeWarningCode.ActiveToDeprecated],
    ['deprecated', 'draft', EdgeWarningCode.DeprecatedToDraft],
    ['deprecated', 'deprecated', EdgeWarningCode.DeprecatedToDeprecated],
    ['active', 'unactive', EdgeWarningCode.ActiveToUnactive],
    ['deprecated', 'unactive', EdgeWarningCode.DeprecatedToUnactive],
  ] as const)('returns %s -> %s as %s', (from, to, code) => {
    const warnings = buildDependsOnStatusWarnings(from, to);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.code).toBe(code);
  });
});
