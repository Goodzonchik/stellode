import { BadRequestException } from '@nestjs/common';
import type { ArchitectureGraph } from '@stellode/models';
import {
  DIAGRAM_LAYER_ORDERS,
  mergeArchitectureGraphs,
  orientGraphByLayerOrder,
} from '@stellode/models';
import type { Neo4jService } from '../../neo4j/neo4j.service';
import { emptyResult } from '../cypher/fold';
import { rel } from '../cypher/rel';
import { mergeStarCrossUnitBridges } from '../models/cross-unit-diagram';
import { excludeArchivedServicesOnProd } from '../models/exclude-archived-services-on-prod';
import { graphQueryResultToArchitectureGraph } from '../models/graph-to-architecture-graph';
import { diagramContextAroundComponentVersions } from './cv-context.cypher';

export const loadCrossUnitBridgeDiagram = async (
  neo4jService: Neo4jService,
  unitIdA: string,
  unitIdB: string,
): Promise<ArchitectureGraph> => {
  const unitIds = [unitIdA, unitIdB];
  const meta = await neo4jService.read(
    `MATCH (c:ComponentVersion)-[:DEPENDS_ON]->(p:ComponentVersion)
        WHERE c.unitId IN $unitIds AND p.unitId IN $unitIds
        RETURN c.unitId AS ct, p.unitId AS pt, coalesce(p.isPublic, false) AS pub`,
    { unitIds },
  );
  const ok = meta.records.filter((rec) => {
    const consumerUnit = `${rec.get('ct') ?? ''}`;
    const providerUnit = `${rec.get('pt') ?? ''}`;
    const isPublic = Boolean(rec.get('pub'));
    const unitSet = new Set([unitIdA, unitIdB]);
    return (
      consumerUnit !== providerUnit &&
      unitSet.has(consumerUnit) &&
      unitSet.has(providerUnit) &&
      isPublic
    );
  });
  if (ok.length === 0) {
    const g = graphQueryResultToArchitectureGraph(emptyResult());
    return orientGraphByLayerOrder(g, DIAGRAM_LAYER_ORDERS.unit);
  }
  const bridgeMatch = `MATCH (c:ComponentVersion)-[r:DEPENDS_ON]->(p:ComponentVersion)
        WHERE c.unitId IN $unitIds AND p.unitId IN $unitIds
          AND c.unitId <> p.unitId AND coalesce(p.isPublic, false) = true`;
  const edgePart = await neo4jService.read(
    `${bridgeMatch}
        RETURN c AS node, ${rel('r')} AS relationship
        UNION ALL
        ${bridgeMatch}
        RETURN p AS node, null AS relationship`,
    { unitIds },
  );
  const graphCore = graphQueryResultToArchitectureGraph(edgePart);
  const ids = [...new Set(graphCore.nodes.map((n) => n.id))];
  if (ids.length === 0) return orientGraphByLayerOrder(graphCore, DIAGRAM_LAYER_ORDERS.unit);
  const expanded = await diagramContextAroundComponentVersions(neo4jService, ids);
  const merged = mergeArchitectureGraphs(graphCore, graphQueryResultToArchitectureGraph(expanded));
  return orientGraphByLayerOrder(
    excludeArchivedServicesOnProd(merged),
    DIAGRAM_LAYER_ORDERS.unit,
  );
};

export const loadCrossUnitDiagram = async (
  neo4jService: Neo4jService,
  centerUnitId: string,
): Promise<ArchitectureGraph> => {
  const centerExist = await neo4jService.read(
    `MATCH (t:Unit {id: $id}) RETURN t LIMIT 1`,
    { id: centerUnitId },
  );
  if (centerExist.records.length === 0) {
    throw new BadRequestException(`Unit not found: ${centerUnitId}`);
  }
  const peerMeta = await neo4jService.read(
    `MATCH (c:ComponentVersion)-[:DEPENDS_ON]->(p:ComponentVersion)
        RETURN c.unitId AS ct, p.unitId AS pt, coalesce(p.isPublic, false) AS pub`,
  );
  const peerIds = [...new Set(
    peerMeta.records.flatMap((rec) => {
      const consumerUnit = `${rec.get('ct') ?? ''}`;
      const providerUnit = `${rec.get('pt') ?? ''}`;
      const isPublic = Boolean(rec.get('pub'));
      if (consumerUnit === providerUnit || !isPublic) return [];
      if (consumerUnit === centerUnitId) return [providerUnit];
      if (providerUnit === centerUnitId) return [consumerUnit];
      return [];
    }),
  )].filter((id) => id.length > 0);
  const unitsRes = await neo4jService.read(
    `MATCH (t:Unit) WHERE t.id IN $unitIds RETURN t AS node, null AS relationship`,
    { unitIds: [centerUnitId, ...peerIds] },
  );
  const base = graphQueryResultToArchitectureGraph(unitsRes);
  return orientGraphByLayerOrder(
    mergeStarCrossUnitBridges(base, centerUnitId, peerIds),
    DIAGRAM_LAYER_ORDERS.crossUnit,
  );
};
