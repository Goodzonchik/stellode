import type { ArchitectureGraph, ArchitectureRelationship, Node } from './graph';

const mergeById = <T extends { id: string }>(
  left: readonly T[],
  right: readonly T[],
): T[] => {
  const map = new Map<string, T>();
  for (const item of left) map.set(item.id, item);
  for (const item of right) map.set(item.id, item);
  return [...map.values()];
};

export const mergeArchitectureGraphs = (
  left: ArchitectureGraph,
  right: ArchitectureGraph,
): ArchitectureGraph => ({
  nodes: mergeById<Node>(left.nodes, right.nodes),
  relationships: mergeById<ArchitectureRelationship>(
    left.relationships,
    right.relationships,
  ),
});
