import type { Neo4jService } from '../neo4j/neo4j.service';
import {
  BlockingRelationDirection,
  parseBlockingRelations,
  throwDeletionBlocked,
} from './version-delete';

const outgoingBlockingQuery = (label: string): string => `
  MATCH (node:${label} {id: $id})
  OPTIONAL MATCH (node)-[rel]->(target)
  RETURN collect(DISTINCT CASE
    WHEN rel IS NULL THEN NULL
    ELSE {
      relationType: type(rel),
      direction: '${BlockingRelationDirection.Outgoing}',
      targetId: target.id,
      targetKind: labels(target)[0],
      targetName: coalesce(target.name, target.version, target.id)
    }
  END) AS outgoing
`;

export const assertNoOutgoingRelations = async (input: {
  readonly neo4jService: Neo4jService;
  readonly label: string;
  readonly id: string;
  readonly entity: string;
}): Promise<void> => {
  const result = await input.neo4jService.read(outgoingBlockingQuery(input.label), {
    id: input.id,
  });
  if (result.records.length === 0) {
    return;
  }
  const blocking = parseBlockingRelations(result.records[0].get('outgoing'));
  if (blocking.length > 0) {
    throwDeletionBlocked(input.entity, blocking);
  }
};

export const assertNoAggregatesOnService = async (input: {
  readonly neo4jService: Neo4jService;
  readonly id: string;
}): Promise<void> => {
  const result = await input.neo4jService.read(
    `
    MATCH (service:Service {id: $id})
    OPTIONAL MATCH (service)-[rel:AGGREGATES]->(feature:Feature)
    RETURN collect(DISTINCT CASE
      WHEN rel IS NULL THEN NULL
      ELSE {
        relationType: type(rel),
        direction: '${BlockingRelationDirection.Outgoing}',
        targetId: feature.id,
        targetKind: 'Feature',
        targetName: coalesce(feature.name, feature.id)
      }
    END) AS outgoing
    `,
    { id: input.id },
  );
  if (result.records.length === 0) {
    return;
  }
  const blocking = parseBlockingRelations(result.records[0].get('outgoing'));
  if (blocking.length > 0) {
    throwDeletionBlocked('service', blocking);
  }
};

export const assertApplicationDeletable = async (input: {
  readonly neo4jService: Neo4jService;
  readonly id: string;
}): Promise<void> => {
  await assertNoOutgoingRelations({
    neo4jService: input.neo4jService,
    label: 'Application',
    id: input.id,
    entity: 'application',
  });
  const usesRefs = await input.neo4jService.read(
    `
    MATCH (fv:FeatureVersion)-[uses:USES_COMPONENT_VERSION]->()
    WHERE uses.applicationId = $id
    RETURN collect(DISTINCT {
      relationType: 'USES_COMPONENT_VERSION',
      direction: '${BlockingRelationDirection.Outgoing}',
      targetId: fv.id,
      targetKind: 'FeatureVersion',
      targetName: coalesce(fv.version, fv.id)
    }) AS refs
    `,
    { id: input.id },
  );
  const dependsRefs = await input.neo4jService.read(
    `
    MATCH ()-[dep:DEPENDS_ON]->()
    WHERE dep.consumerApplicationId = $id OR dep.providerApplicationId = $id
    WITH dep,
      CASE
        WHEN dep.consumerApplicationId = $id THEN dep.consumerFeatureVersionId
        ELSE dep.providerFeatureVersionId
      END AS contextId
    OPTIONAL MATCH (fv:FeatureVersion {id: contextId})
    RETURN collect(DISTINCT {
      relationType: 'DEPENDS_ON',
      direction: '${BlockingRelationDirection.Outgoing}',
      targetId: coalesce(fv.id, contextId, ''),
      targetKind: CASE WHEN fv IS NULL THEN 'DEPENDS_ON' ELSE 'FeatureVersion' END,
      targetName: coalesce(fv.version, contextId, '')
    }) AS refs
    `,
    { id: input.id },
  );
  const blocking = [
    ...parseBlockingRelations(usesRefs.records[0]?.get('refs')),
    ...parseBlockingRelations(dependsRefs.records[0]?.get('refs')),
  ];
  if (blocking.length > 0) {
    throwDeletionBlocked('application', blocking);
  }
};
