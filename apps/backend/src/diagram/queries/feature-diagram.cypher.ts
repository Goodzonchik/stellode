import { BadRequestException } from '@nestjs/common';
import type { ArchitectureGraph } from '@stellode/models';
import {
  DIAGRAM_LAYER_ORDERS,
  mergeArchitectureGraphs,
  orientGraphByLayerOrder,
} from '@stellode/models';
import type { Neo4jService } from '../../neo4j/neo4j.service';
import { activeAggregates } from '../cypher/aggregates';
import { foldResults } from '../cypher/fold';
import { rel } from '../cypher/rel';
import { excludeArchivedServicesOnProd } from '../models/exclude-archived-services-on-prod';
import { graphQueryResultToArchitectureGraph } from '../models/graph-to-architecture-graph';
import {
  dependsOnForFeatureVersion,
  diagramContextAroundComponentVersions,
  providerApplicationsForFeatureDependsOn,
} from './cv-context.cypher';

const readScalar = async (
  neo4jService: Neo4jService,
  query: string,
  parameters: Record<string, string>,
): Promise<string | null> => {
  const r = await neo4jService.read(query, parameters);
  const rec = r.records[0];
  if (!rec) return null;
  const v = rec.get('value') ?? rec.get('id');
  if (typeof v === 'string' && v.length > 0) return v;
  if (v === null || v === undefined) return null;
  const s = `${v}`;
  return s.length > 0 && s !== 'undefined' ? s : null;
};

const resolveParentFeatureElementId = (
  neo4jService: Neo4jService,
  featureVersionId: string,
): Promise<string | null> =>
  readScalar(
    neo4jService,
    `MATCH (f:Feature)-[:HAS_VERSION|HAS_DRAFT]->(fv:FeatureVersion {id: $id})
      RETURN f.id AS value LIMIT 1`,
    { id: featureVersionId },
  );

const featureDiagramUnitIds = async (
  neo4jService: Neo4jService,
  featureId: string,
): Promise<string[]> => {
  const res = await neo4jService.read(
    `MATCH (t:Unit)-[:STAKEHOLDER]->(:Feature {id: $id})
      RETURN DISTINCT t.id AS tid
      UNION
      MATCH (t:Unit)-[:PROVIDES]->(:Service)-[ag:AGGREGATES]->(:Feature {id: $id})
      WHERE ${activeAggregates('ag')}
      RETURN DISTINCT t.id AS tid`,
    { id: featureId },
  );
  return [
    ...new Set(
      res.records.map((rec) => `${rec.get('tid') ?? ''}`).filter((s) => s.length > 0),
    ),
  ];
};

export const architectureGraphForFeatureAndVersion = async (
  neo4jService: Neo4jService,
  featureElementId: string,
  fvId: string,
): Promise<ArchitectureGraph> => {
  const fvStatus =
    (await readScalar(
      neo4jService,
      `MATCH (fv:FeatureVersion {id: $id}) RETURN fv.status AS value LIMIT 1`,
      { id: fvId },
    )) ?? '';
  const usePublishedLineCvFilter = fvStatus === 'active';
  const cvUsesWhere = usePublishedLineCvFilter
    ? `WHERE cv.status IN ['active', 'deprecated']`
    : '';
  const unitIds = await featureDiagramUnitIds(neo4jService, featureElementId);
  const applicationOwnerFilter =
    unitIds.length > 0
      ? ` WHERE EXISTS { MATCH (ownUnit:Unit)-[:OWNS]->(appRoot) WHERE ownUnit.id IN $unitIds }`
      : '';
  const params = { featureId: featureElementId, fvId, unitIds };
  const featureAggregatesMatch = `MATCH (svc:Service)-[ag:AGGREGATES]->(f:Feature {id: $featureId})
      WHERE ${activeAggregates('ag')}`;
  const isDraftFeatureVersion = fvStatus === 'draft';
  const fvCvMatch = `MATCH (fv:FeatureVersion {id: $fvId})-[:USES_COMPONENT_VERSION]->(cv:ComponentVersion)
      ${cvUsesWhere}`;
  const fvAvMatch = isDraftFeatureVersion
    ? `${fvCvMatch}
      MATCH (av:ApplicationVersion {status: 'current'})-[hc:HAS_COMPONENT]->(cv)`
    : `${fvCvMatch}
      MATCH (fv)-[:PINNED_TO_APPLICATION_VERSION]->(av:ApplicationVersion)-[hc:HAS_COMPONENT]->(cv)`;
  const fvUsesAppMatch = `MATCH (fv:FeatureVersion {id: $fvId})-[u:USES_COMPONENT_VERSION]->(cv:ComponentVersion)
      ${cvUsesWhere}
      WITH fv, cv, u.applicationId AS appId
      WHERE appId IS NOT NULL AND appId <> ''
      MATCH (appRoot:Application {id: appId})`;
  const fvUsesAppVersionMatch = isDraftFeatureVersion
    ? `${fvUsesAppMatch}
      MATCH (appRoot)-[ar:HAS_VERSION]->(av:ApplicationVersion {status: 'current'})`
    : `${fvUsesAppMatch}
      MATCH (fv)-[:PINNED_TO_APPLICATION_VERSION]->(av:ApplicationVersion)<-[ar:HAS_VERSION]-(appRoot)`;
  const parts = await Promise.all([
    neo4jService.read(
      `MATCH (f:Feature {id: $featureId}) RETURN f AS node, null AS relationship
        UNION ALL
        MATCH (f:Feature {id: $featureId})-[r:HAS_VERSION|HAS_DRAFT]->(fv {id: $fvId})
        RETURN fv AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `MATCH (t)-[r:STAKEHOLDER]->(f:Feature {id: $featureId})
        RETURN t AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${featureAggregatesMatch} RETURN svc AS node, null AS relationship
        UNION ALL
        ${featureAggregatesMatch} RETURN null AS node, ${rel('ag')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${featureAggregatesMatch}
        MATCH (t:Unit)-[pe:PROVIDES]->(svc)
        RETURN t AS node, null AS relationship
        UNION ALL
        ${featureAggregatesMatch}
        MATCH (t:Unit)-[pe:PROVIDES]->(svc)
        RETURN null AS node, ${rel('pe')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `MATCH (fv:FeatureVersion {id: $fvId})-[r:USES_COMPONENT_VERSION]->(cv:ComponentVersion)
        ${cvUsesWhere}
        RETURN cv AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${fvCvMatch}
        MATCH (co:Component)-[r:HAS_VERSION|HAS_DRAFT]->(cv)
        RETURN co AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${fvCvMatch}
        MATCH (co:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
        RETURN co AS node, null AS relationship
        UNION ALL
        ${fvCvMatch}
        MATCH (co:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
        MATCH (m)-[r:MAINTAINS]->(co)
        RETURN m AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${fvCvMatch}
        MATCH (co:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
        MATCH (tt:Unit)-[ht:HAS_TEAM]->(team:Team)-[:MAINTAINS]->(co)
        RETURN team AS node, null AS relationship
        UNION ALL
        ${fvCvMatch}
        MATCH (co:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
        MATCH (tt:Unit)-[ht:HAS_TEAM]->(team:Team)-[:MAINTAINS]->(co)
        RETURN tt AS node, null AS relationship
        UNION ALL
        ${fvCvMatch}
        MATCH (co:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
        MATCH (tt:Unit)-[ht:HAS_TEAM]->(team:Team)-[:MAINTAINS]->(co)
        RETURN null AS node, ${rel('ht')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${fvAvMatch}
        RETURN null AS node, ${rel('hc')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${fvAvMatch}
        MATCH (appRoot:Application)-[ar:HAS_VERSION]->(av)${applicationOwnerFilter}
        RETURN av AS node, ${rel('ar')} AS relationship
        UNION ALL
        ${fvAvMatch}
        MATCH (appRoot:Application)-[ar:HAS_VERSION]->(av)${applicationOwnerFilter}
        RETURN appRoot AS node, null AS relationship`,
      params,
    ),
    neo4jService.read(
      `${fvUsesAppMatch}
        RETURN appRoot AS node, null AS relationship
        UNION ALL
        ${fvUsesAppVersionMatch}
        RETURN av AS node, ${rel('ar')} AS relationship
        UNION ALL
        ${fvUsesAppVersionMatch}
        MATCH (av)-[hc:HAS_COMPONENT]->(cv)
        RETURN null AS node, ${rel('hc')} AS relationship`,
      params,
    ),
  ]);
  let graph = graphQueryResultToArchitectureGraph(foldResults(parts));
  const hasActiveAggregateToFeature = graph.relationships.some(
    (r) =>
      r.type === 'AGGREGATES' &&
      r.to === featureElementId &&
      (r.properties === undefined || r.properties?.deleted !== true),
  );
  if (hasActiveAggregateToFeature) {
    graph = {
      nodes: graph.nodes,
      relationships: graph.relationships.filter(
        (r) => !(r.type === 'STAKEHOLDER' && r.to === featureElementId),
      ),
    };
  }
  const cvIds = [
    ...new Set(
      graph.nodes.filter((n) => n.labels.includes('ComponentVersion')).map((n) => n.id),
    ),
  ];
  if (cvIds.length > 0) {
    const depsResult = await dependsOnForFeatureVersion(neo4jService, cvIds, fvId);
    const depsGraph = graphQueryResultToArchitectureGraph(depsResult);
    graph = mergeArchitectureGraphs(graph, depsGraph);
    const expandedCvIds = [
      ...new Set([
        ...cvIds,
        ...depsGraph.nodes
          .filter((node) => node.labels.includes('ComponentVersion'))
          .map((node) => node.id),
      ]),
    ];
    const usePinnedApplicationVersions = !isDraftFeatureVersion;
    const context = foldResults([
      await diagramContextAroundComponentVersions(neo4jService, expandedCvIds, {
        featureVersionId: fvId,
        usePinnedApplicationVersions,
      }),
      await providerApplicationsForFeatureDependsOn(neo4jService, cvIds, fvId, {
        usePinnedApplicationVersions,
      }),
    ]);
    graph = mergeArchitectureGraphs(graph, graphQueryResultToArchitectureGraph(context));
  }
  return orientGraphByLayerOrder(
    excludeArchivedServicesOnProd(graph),
    DIAGRAM_LAYER_ORDERS.feature,
  );
};

export const loadFeatureVersionDiagram = async (
  neo4jService: Neo4jService,
  id: string,
): Promise<ArchitectureGraph> => {
  const fvExist = await neo4jService.read(
    `MATCH (fv:FeatureVersion {id: $id}) RETURN fv LIMIT 1`,
    { id },
  );
  if (fvExist.records.length === 0) {
    throw new BadRequestException(`FeatureVersion not found: ${id}`);
  }
  const featureElementId = await resolveParentFeatureElementId(neo4jService, id);
  if (!featureElementId) {
    throw new BadRequestException(`FeatureVersion has no parent Feature: ${id}`);
  }
  return architectureGraphForFeatureAndVersion(neo4jService, featureElementId, id);
};
