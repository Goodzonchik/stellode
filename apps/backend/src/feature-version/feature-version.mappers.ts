import { BadRequestException } from '@nestjs/common';
import {
  filterIdNames,
  requireGraphNode,
  toComponentVersionView,
} from '../common/graph-helpers';
import {
  parseVersionStatus,
  VersionStatus,
  type FeatureBindingReadiness,
  type VersionStatus as VersionStatusType,
} from '@stellode/models';
import type { GraphNode } from '../neo4j/neo4j.service';
import {
  toFeatureBindingReadiness,
  type RawBindingReadinessRow,
} from './to-feature-binding-readiness';

export const serializeFv = (node: GraphNode) => {
  const p = node.properties;
  const status = parseVersionStatus(p.status ?? p.state) ?? VersionStatus.Unactive;
  return { ...p, id: (p.id as string) ?? node.id, status };
};

type FeatureVersionSortable = {
  readonly id: string;
  readonly status: VersionStatusType;
  readonly versionNumber?: string | number;
  readonly version?: string | number;
};

const featureVersionSortRank: Readonly<Record<VersionStatusType, number>> = {
  [VersionStatus.Draft]: 0,
  [VersionStatus.Active]: 1,
  [VersionStatus.Unactive]: 2,
  [VersionStatus.Deprecated]: 3,
};

const toFiniteNumber = (raw: string | number | undefined): number => {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : Number.NEGATIVE_INFINITY;
  if (typeof raw === 'string') {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
  }
  return Number.NEGATIVE_INFINITY;
};

export const compareFeatureVersions = <T extends FeatureVersionSortable>(
  left: T,
  right: T,
): number => {
  const rankDiff = featureVersionSortRank[left.status] - featureVersionSortRank[right.status];
  if (rankDiff !== 0) return rankDiff;

  const versionNumberDiff =
    toFiniteNumber(right.versionNumber) - toFiniteNumber(left.versionNumber);
  if (versionNumberDiff !== 0) return versionNumberDiff;

  const versionDiff = toFiniteNumber(right.version) - toFiniteNumber(left.version);
  if (versionDiff !== 0) return versionDiff;

  return right.id.localeCompare(left.id);
};

export const collectedStrings = (
  records: ReadonlyArray<{ get(key: string): unknown }>,
): string[] =>
  records
    .map((record) => record.get('value'))
    .filter((value): value is string => typeof value === 'string' && value.length > 0);

const isRawBindingReadinessRow = (value: unknown): value is RawBindingReadinessRow => {
  if (typeof value !== 'object' || value === null) return false;
  return 'applicationId' in value && 'componentVersionId' in value;
};

export const toReadinessBindings = (raw: unknown): FeatureBindingReadiness[] => {
  const rows: unknown[] = Array.isArray(raw) ? raw : [];
  return rows.filter(isRawBindingReadinessRow).map((row) => toFeatureBindingReadiness(row));
};

export const assertUsesComponentVersionTargetsAllowed = (
  targets: ReadonlyArray<{ rawStatus: unknown; componentId: string }>,
  inheritedComponentIds: ReadonlySet<string>,
): void => {
  for (const t of targets) {
    const st = parseVersionStatus(t.rawStatus);
    if (st === VersionStatus.Unactive) {
      throw new BadRequestException(
        'Цель USES_COMPONENT_VERSION не может быть в статусе unactive',
      );
    }
    if (st === VersionStatus.Deprecated && !inheritedComponentIds.has(t.componentId)) {
      throw new BadRequestException(
        'Связь с deprecated ComponentVersion допускается только при наследовании от ранее опубликованной версии фичи',
      );
    }
  }
};

const toComponentVersionViews = (raw: unknown) => {
  const rows = Array.isArray(raw) ? raw : [];
  return rows
    .map((cv) =>
      toComponentVersionView({
        id: String((cv as Record<string, unknown>).id ?? ''),
        properties: cv as Record<string, unknown>,
        label: 'ComponentVersion',
      }),
    )
    .filter((view): view is NonNullable<typeof view> => view !== null);
};

const toRelationCount = (value: unknown): number => Number(value ?? 0);

const toInheritedFromId = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const id = String(value);
  return id === '' ? null : id;
};

export const mapFeatureVersionRelations = (record: { get: (key: string) => unknown }) => {
  const fvNode = requireGraphNode(record.get('featureVersion'));
  return {
    ...serializeFv(fvNode),
    services: filterIdNames(record.get('services')),
    componentVersions: toComponentVersionViews(record.get('componentVersions')),
    componentCount: toRelationCount(record.get('componentCount')),
    teamCount: toRelationCount(record.get('teamCount')),
    inheritedFromId: toInheritedFromId(record.get('inheritedFromId')),
  };
};
