import { BadRequestException } from '@nestjs/common';
import type { ArchitectureGraph, Node } from '@stellode/models';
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
  dependsOnForCvSet,
  diagramContextAroundComponentVersions,
} from './cv-context.cypher';

export const loadServiceDiagram = async (
  neo4jService: Neo4jService,
  serviceId: string,
  projection: 'on-prod' | 'draft' = 'on-prod',
): Promise<ArchitectureGraph> => {
  const params = { id: serviceId, includeDeleted: projection === 'draft' };
  const aggCondition = `($includeDeleted OR ${activeAggregates('ag')})`;
  const serviceFeatureMatch = `MATCH (s:Service {id: $id})-[ag:AGGREGATES]->(f:Feature)
      WHERE ${aggCondition}`;
  const serviceCvMatch = `${serviceFeatureMatch}
      MATCH (f)-[:HAS_VERSION|HAS_DRAFT]->(fv:FeatureVersion)
      MATCH (fv)-[:USES_COMPONENT_VERSION]->(cv:ComponentVersion)
      WHERE cv.status IN ['active', 'deprecated']`;
  const serviceAvMatch = `${serviceCvMatch}
      MATCH (av:ApplicationVersion {status: 'current'})-[hc:HAS_COMPONENT]->(cv)`;
  const providesMatch = `MATCH (t:Unit)-[pe:PROVIDES]->(s:Service {id: $id})`;
  const ex = await neo4jService.read(
    `MATCH (:Unit)-[:PROVIDES]->(s:Service {id: $id}) RETURN s LIMIT 1`,
    { id: serviceId },
  );
  if (ex.records.length === 0) throw new BadRequestException(`Service not found: ${serviceId}`);
  const parts = await Promise.all([
    neo4jService.read(
      `${providesMatch} RETURN t AS node, null AS relationship
          UNION ALL
          ${providesMatch} RETURN s AS node, null AS relationship
          UNION ALL
          ${providesMatch} RETURN null AS node, ${rel('pe')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${serviceFeatureMatch} RETURN f AS node, null AS relationship
          UNION ALL
          ${serviceFeatureMatch} RETURN null AS node, ${rel('ag')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${serviceFeatureMatch}
          MATCH (f)-[r:HAS_VERSION|HAS_DRAFT]->(fv:FeatureVersion {status: 'active'})
          RETURN fv AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${serviceFeatureMatch}
          MATCH (f)-[:HAS_VERSION|HAS_DRAFT]->(fv:FeatureVersion {status: 'active'})
          MATCH (fv)-[:USES_COMPONENT_VERSION]->(cv:ComponentVersion)
          WHERE cv.status IN ['active', 'deprecated']
          MATCH (co:Component)-[r:HAS_VERSION|HAS_DRAFT]->(cv)
          RETURN co AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${serviceCvMatch}
          MATCH (co:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
          RETURN co AS node, null AS relationship
          UNION ALL
          ${serviceCvMatch}
          MATCH (co:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
          MATCH (m)-[r:MAINTAINS]->(co)
          RETURN m AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${serviceCvMatch}
          MATCH (co:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
          MATCH (tt:Unit)-[ht:HAS_TEAM]->(team:Team)-[:MAINTAINS]->(co)
          RETURN team AS node, null AS relationship
          UNION ALL
          ${serviceCvMatch}
          MATCH (co:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
          MATCH (tt:Unit)-[ht:HAS_TEAM]->(team:Team)-[:MAINTAINS]->(co)
          RETURN tt AS node, null AS relationship
          UNION ALL
          ${serviceCvMatch}
          MATCH (co:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
          MATCH (tt:Unit)-[ht:HAS_TEAM]->(team:Team)-[:MAINTAINS]->(co)
          RETURN null AS node, ${rel('ht')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${serviceAvMatch}
          RETURN null AS node, ${rel('hc')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${serviceAvMatch}
          RETURN av AS node, null AS relationship`,
      params,
    ),
    neo4jService.read(
      `${serviceAvMatch}
          MATCH (appRoot)-[ar:HAS_VERSION]->(av)
          RETURN av AS node, null AS relationship
          UNION ALL
          ${serviceAvMatch}
          MATCH (appRoot)-[ar:HAS_VERSION]->(av)
          RETURN null AS node, ${rel('ar')} AS relationship
          UNION ALL
          ${serviceAvMatch}
          MATCH (appRoot:Application)-[ar:HAS_VERSION]->(av)
          RETURN appRoot AS node, null AS relationship`,
      params,
    ),
  ]);
  return orientGraphByLayerOrder(
    graphQueryResultToArchitectureGraph(foldResults(parts)),
    DIAGRAM_LAYER_ORDERS.service,
  );
};

export const enrichServiceIntegrationsDiagram = async (
  neo4jService: Neo4jService,
  serviceId: string,
  projection: 'on-prod' | 'draft',
  base: ArchitectureGraph,
): Promise<ArchitectureGraph> => {
  const cvIds = [
    ...new Set(
      base.nodes
        .filter((n: Node) => n.labels.includes('ComponentVersion'))
        .map((n: Node) => n.id),
    ),
  ];
  if (cvIds.length === 0) return base;
  const extra = foldResults([
    await dependsOnForCvSet(neo4jService, cvIds),
    await diagramContextAroundComponentVersions(neo4jService, cvIds),
  ]);
  const merged = mergeArchitectureGraphs(base, graphQueryResultToArchitectureGraph(extra));
  const graph =
    projection === 'on-prod'
      ? excludeArchivedServicesOnProd(merged, { retainServiceIds: [serviceId] })
      : merged;
  return orientGraphByLayerOrder(graph, DIAGRAM_LAYER_ORDERS.service);
};
