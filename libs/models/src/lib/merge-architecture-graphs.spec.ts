import type { ArchitectureGraph } from './graph';
import { mergeArchitectureGraphs } from './merge-architecture-graphs';

describe('mergeArchitectureGraphs', () => {
  it('unions nodes and relationships preferring right on id conflict', () => {
    const left: ArchitectureGraph = {
      nodes: [
        { id: 'a', labels: ['Application'], type: 'application', name: 'Left' },
        { id: 'b', labels: ['Unit'], type: 'unit', name: 'OnlyLeft' },
      ],
      relationships: [{ id: 'r1', type: 'DEPENDS_ON', from: 'x', to: 'y' }],
    };
    const right: ArchitectureGraph = {
      nodes: [
        { id: 'a', labels: ['Application'], type: 'application', name: 'Right' },
        { id: 'c', labels: ['Unit'], type: 'unit', name: 'OnlyRight' },
      ],
      relationships: [
        { id: 'r1', type: 'DEPENDS_ON', from: 'x', to: 'z' },
        { id: 'r2', type: 'USES_COMPONENT_VERSION', from: 'fv', to: 'cv' },
      ],
    };
    const merged = mergeArchitectureGraphs(left, right);
    expect(merged.nodes.find((n) => n.id === 'a')?.name).toBe('Right');
    expect(merged.nodes.map((n) => n.id).sort()).toEqual(['a', 'b', 'c']);
    expect(merged.relationships.find((r) => r.id === 'r1')?.to).toBe('z');
    expect(merged.relationships.map((r) => r.id).sort()).toEqual(['r1', 'r2']);
  });
});
