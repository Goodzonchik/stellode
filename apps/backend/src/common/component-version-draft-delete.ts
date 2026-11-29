import { BadRequestException } from '@nestjs/common';
import type { Neo4jService } from '../neo4j/neo4j.service';
import {
  BlockingRelationDirection,
  parseBlockingRelations,
  throwDeletionBlocked,
} from './version-delete';

export const removeComponentVersionDraft = async (
  neo4jService: Neo4jService,
  componentVersionId: string,
): Promise<void> => {
  const checkQuery = `
    MATCH (component:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv:ComponentVersion {id: $componentVersionId, status: 'draft'})
    WITH DISTINCT cv
    OPTIONAL MATCH (cv)<-[incomingRel]-(source)
      WHERE NOT type(incomingRel) IN ['HAS_DRAFT', 'HAS_VERSION', 'INHERITED']
    WITH cv, collect(DISTINCT CASE
      WHEN incomingRel IS NULL THEN NULL
      ELSE {
        relationType: type(incomingRel),
        direction: '${BlockingRelationDirection.Incoming}',
        targetId: source.id,
        targetKind: labels(source)[0],
        targetName: coalesce(source.name, source.version, source.id)
      }
    END) AS incoming
    OPTIONAL MATCH (cv)-[outgoingRel]->(target)
      WHERE NOT type(outgoingRel) IN ['INHERITED']
    RETURN cv.id AS id, incoming, collect(DISTINCT CASE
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
  const check = await neo4jService.read(checkQuery, { componentVersionId });
  if (check.records.length === 0) {
    throw new BadRequestException('Cannot delete componentVersion: must be draft linked to component');
  }
  const incoming = parseBlockingRelations(check.records[0].get('incoming'));
  const outgoing = parseBlockingRelations(check.records[0].get('outgoing'));
  const blockingRelations = [...incoming, ...outgoing];
  if (blockingRelations.length > 0) {
    throwDeletionBlocked('componentVersion', blockingRelations);
  }

  await neo4jService.write(
    `MATCH (cv:ComponentVersion {id: $componentVersionId}) DETACH DELETE cv`,
    { componentVersionId },
  );
};
