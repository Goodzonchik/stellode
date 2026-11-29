import { BadRequestException } from '@nestjs/common';
import type { ArchitectureGraph, Node } from '@stellode/models';
import {
  DIAGRAM_LAYER_ORDERS,
  mergeArchitectureGraphs,
  orientGraphByLayerOrder,
} from '@stellode/models';
import type { Neo4jService } from '../../neo4j/neo4j.service';
import { foldResults } from '../cypher/fold';
import { rel } from '../cypher/rel';
import { graphQueryResultToArchitectureGraph } from '../models/graph-to-architecture-graph';
import { componentDiagramContextAroundVersions } from './cv-context.cypher';

export const loadComponentDiagram = async (
  neo4jService: Neo4jService,
  id: string,
): Promise<ArchitectureGraph> => {
  const componentExist = await neo4jService.read(
    `MATCH (co:Component {id: $id}) RETURN co LIMIT 1`,
    { id },
  );
  if (componentExist.records.length === 0) {
    throw new BadRequestException(`Component not found: ${id}`);
  }
  const baseParts = await Promise.all([
    neo4jService.read(
      `MATCH (co:Component {id: $id}) RETURN co AS node, null AS relationship`,
      { id },
    ),
    neo4jService.read(
      `MATCH (m)-[r:MAINTAINS]->(co:Component {id: $id})
          RETURN m AS node, ${rel('r')} AS relationship`,
      { id },
    ),
    neo4jService.read(
      `MATCH (co:Component {id: $id})-[r:HAS_DRAFT]->(v)
          RETURN v AS node, ${rel('r')} AS relationship`,
      { id },
    ),
    neo4jService.read(
      `MATCH (co:Component {id: $id})-[r:HAS_VERSION]->(v)
          RETURN v AS node, ${rel('r')} AS relationship`,
      { id },
    ),
  ]);
  const baseGraphAll = graphQueryResultToArchitectureGraph(foldResults(baseParts));
  const componentNode = baseGraphAll.nodes.find((node) => node.labels.includes('Component'));
  const teamNodes = baseGraphAll.relationships
    .filter((relationship) => relationship.type === 'MAINTAINS' && relationship.to === id)
    .map((relationship) => relationship.from);
  const draftVersionIds = baseGraphAll.relationships
    .filter((relationship) => relationship.type === 'HAS_DRAFT' && relationship.from === id)
    .map((relationship) => relationship.to);
  const latestVersion = baseGraphAll.relationships
    .filter((relationship) => relationship.type === 'HAS_VERSION' && relationship.from === id)
    .map((relationship) => ({
      relationship,
      node: baseGraphAll.nodes.find((node) => node.id === relationship.to),
    }))
    .filter(
      (item): item is { relationship: ArchitectureGraph['relationships'][number]; node: Node } =>
        item.node !== undefined,
    )
    .sort((left, right) => (right.node.versionNumber ?? -1) - (left.node.versionNumber ?? -1))[0];
  const keepNodeIds = new Set<string>([
    ...(componentNode ? [componentNode.id] : []),
    ...teamNodes,
    ...draftVersionIds,
    ...(latestVersion ? [latestVersion.node.id] : []),
  ]);
  const keepRelationshipIds = new Set<string>([
    ...baseGraphAll.relationships
      .filter((relationship) => relationship.type === 'MAINTAINS' && relationship.to === id)
      .map((relationship) => relationship.id),
    ...baseGraphAll.relationships
      .filter((relationship) => relationship.type === 'HAS_DRAFT' && relationship.from === id)
      .map((relationship) => relationship.id),
    ...(latestVersion ? [latestVersion.relationship.id] : []),
  ]);
  const baseGraph: ArchitectureGraph = {
    nodes: baseGraphAll.nodes.filter((node) => keepNodeIds.has(node.id)),
    relationships: baseGraphAll.relationships.filter((relationship) =>
      keepRelationshipIds.has(relationship.id),
    ),
  };
  const cvIds = [
    ...new Set(
      baseGraph.nodes.filter((node) => node.labels.includes('ComponentVersion')).map((node) => node.id),
    ),
  ];
  if (cvIds.length === 0) {
    return orientGraphByLayerOrder(baseGraph, DIAGRAM_LAYER_ORDERS.component);
  }
  const context = await componentDiagramContextAroundVersions(neo4jService, cvIds);
  const graph = mergeArchitectureGraphs(baseGraph, graphQueryResultToArchitectureGraph(context));
  return orientGraphByLayerOrder(graph, DIAGRAM_LAYER_ORDERS.component);
};
