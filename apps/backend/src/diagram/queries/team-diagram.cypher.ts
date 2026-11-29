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

const assertTeamExists = async (
  neo4jService: Neo4jService,
  teamId: string,
): Promise<void> => {
  const r = await neo4jService.read(
    `MATCH (:Unit)-[:HAS_TEAM]->(tm:Team {id: $id}) RETURN tm LIMIT 1`,
    { id: teamId },
  );
  if (r.records.length === 0) throw new BadRequestException(`Team not found: ${teamId}`);
};

export const loadTeamDiagram = async (
  neo4jService: Neo4jService,
  teamId: string,
): Promise<ArchitectureGraph> => {
  const params = { id: teamId };
  const teamCvMatch = `MATCH (tm:Team {id: $id})-[:MAINTAINS]-(c:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv:ComponentVersion)
      WHERE cv.status IN ['active', 'deprecated']`;
  const teamFeatureMatch = `${teamCvMatch}
      MATCH (fv:FeatureVersion {status: 'active'})-[:USES_COMPONENT_VERSION]->(cv)
      MATCH (feat:Feature)-[:HAS_VERSION|HAS_DRAFT]->(fv)`;
  const teamAvMatch = `${teamCvMatch}
      MATCH (av:ApplicationVersion {status: 'current'})-[hc:HAS_COMPONENT]->(cv)`;
  await assertTeamExists(neo4jService, teamId);
  const parts = await Promise.all([
    neo4jService.read(
      `MATCH (tm:Team {id: $id}) RETURN tm AS node, null AS relationship`,
      params,
    ),
    neo4jService.read(
      `MATCH (tm:Team {id: $id})-[r:MAINTAINS]-(o) RETURN o AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `MATCH (tm:Team {id: $id})-[:MAINTAINS]-(c:Component)-[r:HAS_VERSION|HAS_DRAFT]->(cv:ComponentVersion)
          WHERE cv.status IN ['active', 'deprecated']
          RETURN cv AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${teamCvMatch}
          MATCH (u:FeatureVersion {status: 'active'})-[r:USES_COMPONENT_VERSION]->(cv)
          RETURN u AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${teamCvMatch}
          MATCH (fv:FeatureVersion {status: 'active'})-[:USES_COMPONENT_VERSION]->(cv)
          MATCH (f)-[r:HAS_VERSION|HAS_DRAFT]->(fv)
          RETURN f AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${teamFeatureMatch}
          RETURN DISTINCT feat AS node, null AS relationship
          UNION ALL
          ${teamFeatureMatch}
          MATCH (svc)-[ag:AGGREGATES]->(feat) WHERE ${activeAggregates('ag')}
          RETURN svc AS node, ${rel('ag')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${teamAvMatch}
          RETURN null AS node, ${rel('hc')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${teamAvMatch}
          RETURN av AS node, null AS relationship`,
      params,
    ),
    neo4jService.read(
      `${teamAvMatch}
          MATCH (appRoot)-[ar:HAS_VERSION]->(av)
          RETURN av AS node, null AS relationship
          UNION ALL
          ${teamAvMatch}
          MATCH (appRoot)-[ar:HAS_VERSION]->(av)
          RETURN null AS node, ${rel('ar')} AS relationship
          UNION ALL
          ${teamAvMatch}
          MATCH (appRoot:Application)-[ar:HAS_VERSION]->(av)
          RETURN appRoot AS node, null AS relationship`,
      params,
    ),
    neo4jService.read(
      `${teamCvMatch}
          WITH collect(DISTINCT cv.id) AS ids
          MATCH (a:ComponentVersion)-[r:DEPENDS_ON]->(b:ComponentVersion)
          WHERE a.id IN ids AND b.id IN ids
          RETURN null AS node, ${rel('r')} AS relationship`,
      params,
    ),
  ]);
  return orientGraphByLayerOrder(
    excludeArchivedServicesOnProd(graphQueryResultToArchitectureGraph(foldResults(parts))),
    DIAGRAM_LAYER_ORDERS.team,
  );
};
