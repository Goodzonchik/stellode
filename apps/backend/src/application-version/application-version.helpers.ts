import { BadRequestException } from '@nestjs/common';
import {
  isApplicationComponentStatus,
  type ApplicationComponentStatus,
  type ReleaseComponentSelectionDto,
} from '@stellode/models';
import { Neo4jService, type GraphNode } from '../neo4j/neo4j.service';

export const mapAppVersionRow = (node: GraphNode) => {
  const p = node.properties as Record<string, unknown>;
  return { id: (p.id as string) ?? node.id, ...p };
};

export const groupOtherAppEdgeStatuses = (
  rows: ReadonlyArray<{ readonly id: string; readonly status: string }>,
): Map<string, ApplicationComponentStatus[]> => {
  const byCv = new Map<string, ApplicationComponentStatus[]>();
  for (const row of rows) {
    if (!isApplicationComponentStatus(row.status)) continue;
    byCv.set(row.id, [...(byCv.get(row.id) ?? []), row.status]);
  }
  return byCv;
};

export const buildHypotheticalEdgeStatuses = (
  affectedIds: readonly string[],
  otherAppEdges: ReadonlyMap<string, readonly ApplicationComponentStatus[]>,
  nextIds: readonly string[],
  nextStatuses: ReadonlyMap<string, ApplicationComponentStatus>,
): Map<string, ApplicationComponentStatus[]> => {
  const nextIdSet = new Set(nextIds);
  return new Map(
    affectedIds.map((id) => {
      const fromOthers = [...(otherAppEdges.get(id) ?? [])];
      const own = nextIdSet.has(id) ? nextStatuses.get(id) : undefined;
      const edges = own === undefined ? fromOthers : [...fromOthers, own];
      return [id, edges] as const;
    }),
  );
};

export const normalizeComponents = (
  components: ReleaseComponentSelectionDto[] | undefined,
): ReleaseComponentSelectionDto[] => {
  const list = components ?? [];
  const byId = new Map<string, ReleaseComponentSelectionDto>();
  for (const row of list) {
    const componentVersionId = String(row.componentVersionId ?? '').trim();
    const status = String(row.status ?? '').trim();
    if (!componentVersionId || !isApplicationComponentStatus(status)) {
      throw new BadRequestException(
        'Each component requires componentVersionId and status active|deprecated',
      );
    }
    byId.set(componentVersionId, { componentVersionId, status });
  }
  return [...byId.values()];
};

export const loadCurrentCompositionIds = async (
  neo4jService: Neo4jService,
  applicationVersionId: string,
): Promise<string[]> => {
  const query = `
      MATCH (av:ApplicationVersion {id: $applicationVersionId})-[:HAS_COMPONENT]->(cv:ComponentVersion)
      RETURN cv.id AS value
    `;
  const result = await neo4jService.read(query, { applicationVersionId });
  return result.records.map((r) => String(r.get('value') ?? '')).filter((x) => x.length > 0);
};
