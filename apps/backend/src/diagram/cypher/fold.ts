import type { GraphQueryResult } from '../../neo4j/neo4j.service';
import { mergeGraphDiagramResults } from '../models/graph-to-architecture-graph';

export const emptyResult = (): GraphQueryResult => ({ records: [] });

export const foldResults = (parts: GraphQueryResult[]): GraphQueryResult =>
  parts.reduce((a, q) => mergeGraphDiagramResults(a, q), emptyResult());
