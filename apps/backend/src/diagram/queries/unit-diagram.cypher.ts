import { BadRequestException } from '@nestjs/common';
import type { ArchitectureGraph } from '@stellode/models';
import {
  DIAGRAM_LAYER_ORDERS,
  orientGraphByLayerOrder,
} from '@stellode/models';
import type { Neo4jService } from '../../neo4j/neo4j.service';
import { activeAggregates } from '../cypher/aggregates';
import { foldResults } from '../cypher/fold';
import { rel } from '../cypher/rel';
import { excludeArchivedServicesOnProd } from '../models/exclude-archived-services-on-prod';
import { graphQueryResultToArchitectureGraph } from '../models/graph-to-architecture-graph';

export const loadUnitDiagram = async (
  neo4jService: Neo4jService,
  unitId: string,
): Promise<ArchitectureGraph> => {
  const params = { id: unitId };
  const unitOwnedCurrentAv = `MATCH (t:Unit {id: $id})-[:HAS_TEAM]-(tm:Team)-[:MAINTAINS]-(c:Component)
      -[:HAS_VERSION|HAS_DRAFT]->(cv:ComponentVersion)
      WHERE cv.status IN ['active', 'deprecated']
      MATCH (t)-[:OWNS]->(appRoot:Application)-[:HAS_VERSION]->(av:ApplicationVersion {status: 'current'})
      MATCH (av)-[hc:HAS_COMPONENT]->(cv)
      WHERE hc.status IN ['active', 'deprecated']`;
  const unitHubFeature = `MATCH (t:Unit {id: $id})-[:PROVIDES]-(svc:Service)-[ag:AGGREGATES]->(feat:Feature)
      WHERE ${activeAggregates('ag')}`;
  const unitHubFeatureUses = `${unitHubFeature}
      MATCH (feat)-[:HAS_VERSION|HAS_DRAFT]->(fv:FeatureVersion)
      WHERE fv.status IN ['draft', 'active', 'deprecated']
      MATCH (fv)-[uses:USES_COMPONENT_VERSION]->(cv:ComponentVersion)
      WHERE cv.status IN ['active', 'deprecated']
      MATCH (t)-[:HAS_TEAM]-(tm:Team)-[:MAINTAINS]-(c:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
      MATCH (t)-[:OWNS]->(:Application)-[:HAS_VERSION]->(:ApplicationVersion {status: 'current'})-[hc:HAS_COMPONENT]->(cv)
      WHERE hc.status IN ['active', 'deprecated']`;
  const ex = await neo4jService.read(
    `MATCH (t:Unit {id: $id}) RETURN t LIMIT 1`,
    params,
  );
  if (ex.records.length === 0) throw new BadRequestException(`Unit not found: ${unitId}`);
  const parts = await Promise.all([
    neo4jService.read(
      `MATCH (t:Unit {id: $id}) RETURN t AS node, null AS relationship`,
      params,
    ),
    neo4jService.read(
      `MATCH (t:Unit {id: $id})-[r:HAS_TEAM]-(o) RETURN o AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${unitOwnedCurrentAv}
          MATCH (tm)-[r:MAINTAINS]-(c)
          RETURN c AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `MATCH (t:Unit {id: $id})-[r:PROVIDES]-(o) RETURN o AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `MATCH (t:Unit {id: $id})-[:PROVIDES]-(svc:Service)-[ag:AGGREGATES]->(feat:Feature)
          WHERE ${activeAggregates('ag')}
          RETURN feat AS node, ${rel('ag')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${unitOwnedCurrentAv}
          MATCH (t)-[r:OWNS]->(appRoot)
          RETURN appRoot AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${unitHubFeature}
          MATCH (feat)-[hv:HAS_VERSION|HAS_DRAFT]->(fv:FeatureVersion)
          WHERE fv.status IN ['draft', 'active', 'deprecated']
          RETURN fv AS node, ${rel('hv')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${unitHubFeatureUses}
          RETURN null AS node, ${rel('uses')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${unitOwnedCurrentAv}
          MATCH (c)-[r:HAS_VERSION|HAS_DRAFT]->(cv)
          RETURN cv AS node, ${rel('r')} AS relationship
          UNION ALL
          ${unitHubFeatureUses}
          MATCH (c)-[r:HAS_VERSION|HAS_DRAFT]->(cv)
          RETURN cv AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${unitOwnedCurrentAv}
          RETURN null AS node, ${rel('hc')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${unitOwnedCurrentAv}
          RETURN av AS node, null AS relationship`,
      params,
    ),
    neo4jService.read(
      `${unitOwnedCurrentAv}
          MATCH (appRoot)-[ar:HAS_VERSION]->(av)
          RETURN null AS node, ${rel('ar')} AS relationship
          UNION ALL
          ${unitOwnedCurrentAv}
          MATCH (appRoot:Application)-[ar:HAS_VERSION]->(av)
          RETURN appRoot AS node, null AS relationship`,
      params,
    ),
  ]);
  return orientGraphByLayerOrder(
    excludeArchivedServicesOnProd(graphQueryResultToArchitectureGraph(foldResults(parts))),
    DIAGRAM_LAYER_ORDERS.unit,
  );
};
