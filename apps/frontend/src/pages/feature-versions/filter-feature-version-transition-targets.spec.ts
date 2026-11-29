import { VersionStatus } from '@stellode/models';
import {
  buildFeatureVersionTransitionContext,
  filterFeatureVersionTransitionTargets,
} from './filter-feature-version-transition-targets';

describe('filterFeatureVersionTransitionTargets', () => {
  const openContext = {
    hasOtherDraft: false,
    hasOtherActive: false,
    isLatestNonDraft: true,
  };

  it('keeps draft and unactive for active when no other draft', () => {
    const targets = [
      VersionStatus.Active,
      VersionStatus.Draft,
      VersionStatus.Unactive,
      VersionStatus.Deprecated,
    ];

    const filtered = filterFeatureVersionTransitionTargets(
      VersionStatus.Active,
      targets,
      openContext,
    );

    expect(filtered).toEqual([
      VersionStatus.Active,
      VersionStatus.Draft,
      VersionStatus.Unactive,
      VersionStatus.Deprecated,
    ]);
  });

  it('hides draft for active when another draft exists', () => {
    const filtered = filterFeatureVersionTransitionTargets(
      VersionStatus.Active,
      [VersionStatus.Draft, VersionStatus.Unactive],
      { ...openContext, hasOtherDraft: true },
    );

    expect(filtered).toEqual([VersionStatus.Unactive]);
  });

  it('keeps targets unchanged for draft source', () => {
    const targets = [VersionStatus.Active, VersionStatus.Deprecated];

    const filtered = filterFeatureVersionTransitionTargets(
      VersionStatus.Draft,
      targets,
      openContext,
    );

    expect(filtered).toEqual(targets);
  });

  it('allows unactive to active when latest non-draft and no other active', () => {
    const filtered = filterFeatureVersionTransitionTargets(
      VersionStatus.Unactive,
      [VersionStatus.Active],
      openContext,
    );

    expect(filtered).toEqual([VersionStatus.Active]);
  });

  it('hides unactive to active when not latest non-draft', () => {
    const filtered = filterFeatureVersionTransitionTargets(
      VersionStatus.Unactive,
      [VersionStatus.Active],
      { ...openContext, isLatestNonDraft: false },
    );

    expect(filtered).toEqual([]);
  });

  it('hides unactive to active when another active exists', () => {
    const filtered = filterFeatureVersionTransitionTargets(
      VersionStatus.Unactive,
      [VersionStatus.Active],
      { ...openContext, hasOtherActive: true },
    );

    expect(filtered).toEqual([]);
  });
});

describe('buildFeatureVersionTransitionContext', () => {
  it('marks highest non-draft version as latest', () => {
    const rows = [
      { id: 'd1', status: 'draft', versionNumber: 3 },
      { id: 'u1', status: 'unactive', versionNumber: 2 },
      { id: 'a1', status: 'active', versionNumber: 1 },
    ];

    expect(buildFeatureVersionTransitionContext(rows[1], rows)).toEqual({
      hasOtherDraft: true,
      hasOtherActive: true,
      isLatestNonDraft: true,
    });
    expect(buildFeatureVersionTransitionContext(rows[2], rows).isLatestNonDraft).toBe(false);
  });
});
