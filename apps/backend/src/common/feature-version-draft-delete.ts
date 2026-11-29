import { BadRequestException } from '@nestjs/common';
import type { Neo4jService } from '../neo4j/neo4j.service';
import {
  BlockingRelationDirection,
  parseBlockingRelations,
  throwDeletionBlocked,
} from './version-delete';

export const removeFeatureVersionDraft = async (
  neo4jService: Neo4jService,
  featureVersionId: string,
): Promise<void> => {
  const checkQuery = `
    MATCH (feature:Feature)-[:HAS_VERSION|HAS_DRAFT]->(fv:FeatureVersion {id: $featureVersionId, status: 'draft'})
    WITH DISTINCT fv
    OPTIONAL MATCH (fv)<-[incomingRel]-(source)
      WHERE NOT type(incomingRel) IN ['HAS_DRAFT', 'HAS_VERSION', 'INHERITED']
    WITH fv, collect(DISTINCT CASE
      WHEN incomingRel IS NULL THEN NULL
      ELSE {
        relationType: type(incomingRel),
        direction: '${BlockingRelationDirection.Incoming}',
        targetId: source.id,
        targetKind: labels(source)[0],
        targetName: coalesce(source.name, source.version, source.id)
      }
    END) AS incoming
    OPTIONAL MATCH (fv)-[outgoingRel]->(target)
      WHERE NOT type(outgoingRel) IN ['INHERITED', 'USES_COMPONENT_VERSION']
    RETURN fv.id AS id, incoming, collect(DISTINCT CASE
      WHEN outgoingRel IS NULL THEN NULL
      ELSE {
        relationType: type(outgoingRel),
        direction: '${BlockingRelationDirection.Outgoing}',
        targetId: target.id,
        targetKind: labels(target)[0],
        targetName: coalesce(target.name, target.version, target.id)
      }
    END) AS outgoing
  `;
  const check = await neo4jService.read(checkQuery, { featureVersionId });
  if (check.records.length === 0) {
    throw new BadRequestException('Cannot delete featureVersion: must be latest draft');
  }
  const incoming = parseBlockingRelations(check.records[0].get('incoming'));
  const outgoing = parseBlockingRelations(check.records[0].get('outgoing'));
  const blockingRelations = [...incoming, ...outgoing];
  if (blockingRelations.length > 0) {
    throwDeletionBlocked('featureVersion', blockingRelations);
  }

  await neo4jService.write(
    `
    MATCH ()-[dep:DEPENDS_ON]->()
    WHERE dep.consumerFeatureVersionId = $featureVersionId
    DELETE dep
    `,
    { featureVersionId },
  );
  await neo4jService.write(
    `MATCH (fv:FeatureVersion {id: $featureVersionId}) DETACH DELETE fv`,
    { featureVersionId },
  );
};
