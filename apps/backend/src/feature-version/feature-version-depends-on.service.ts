import { Injectable } from '@nestjs/common';
import type { DependsOnContextDto } from '@stellode/models';
import {
  dependsOnContextProps,
  dependsOnContextsEqual,
  dependsOnMatchKeyParams,
  dependsOnMatchKeysWhere,
} from '../common/depends-on-context-props';
import { Neo4jService, type Neo4jRun } from '../neo4j/neo4j.service';
import { buildInheritedFeatureDependsOnContext } from './build-inherited-feature-depends-on-context';
import { buildRaisedDependsOnContext } from './build-raised-depends-on-context';
import { isRaiseDependsOnIncomingEdge } from './is-raise-depends-on-incoming-edge';
import { isRaiseDependsOnSourceEdge } from './is-raise-depends-on-source-edge';
import { parseDependsOnContext } from './parse-depends-on-context';

@Injectable()
export class FeatureVersionDependsOnService {
  constructor(private readonly neo4jService: Neo4jService) {}

  async inheritDependsOnFromPreviousFeatureVersion(featureVersionId: string) {
    const result = await this.neo4jService.read(
      `
      MATCH (draft:FeatureVersion {id: $featureVersionId})-[:INHERITED]->(prev:FeatureVersion)
      MATCH (prev)-[:USES_COMPONENT_VERSION]->(cons:ComponentVersion)
        -[dep:DEPENDS_ON]->(prov:ComponentVersion)
      WHERE dep.consumerFeatureVersionId = prev.id
      RETURN cons.id AS sourceId, prov.id AS targetId, properties(dep) AS context
      `,
      { featureVersionId },
    );
    for (const record of result.records) {
      const sourceId = record.get('sourceId');
      const targetId = record.get('targetId');
      const contextRaw = record.get('context');
      if (typeof sourceId !== 'string' || typeof targetId !== 'string') continue;
      const nextContext = buildInheritedFeatureDependsOnContext(
        parseDependsOnContext(contextRaw),
        featureVersionId,
      );
      await this.createDependsOnWithContext(sourceId, targetId, nextContext);
    }
  }

  async syncOutgoingDependsOnForApplication(
    fromComponentVersionId: string,
    toComponentVersionId: string,
    applicationId: string,
    featureVersionId: string,
    run?: Neo4jRun,
  ) {
    const sourceEdges = await this.readOutgoingDependsOnForRaise(
      fromComponentVersionId,
      applicationId,
      featureVersionId,
      run,
    );
    if (sourceEdges.length === 0) {
      await this.rewriteOutgoingDependsOnFeatureVersion(
        toComponentVersionId,
        applicationId,
        featureVersionId,
        run,
      );
      return;
    }
    await this.deleteOutgoingDependsOnForRaise(
      toComponentVersionId,
      applicationId,
      featureVersionId,
      run,
    );
    for (const edge of sourceEdges) {
      const context = buildRaisedDependsOnContext(edge.context, featureVersionId, applicationId);
      await this.createDependsOnWithContext(toComponentVersionId, edge.targetId, context, run);
    }
  }

  async retargetIncomingDependsOnForRaise(
    fromComponentVersionId: string,
    toComponentVersionId: string,
    applicationId: string,
    featureVersionId: string,
    run?: Neo4jRun,
  ) {
    const write: Neo4jRun = run ?? ((query, parameters) => this.neo4jService.write(query, parameters));
    const execute: Neo4jRun = run ?? ((query, parameters) => this.neo4jService.read(query, parameters));
    const edges = await this.readIncomingDependsOnForRaise(
      fromComponentVersionId,
      applicationId,
      featureVersionId,
      run,
    );
    for (const edge of edges) {
      const matchKeys = dependsOnMatchKeyParams(edge.context);
      await write(
        `
        MATCH (source:ComponentVersion {id: $sourceId})-[r:DEPENDS_ON]->(:ComponentVersion {id: $fromId})
        WHERE ${dependsOnMatchKeysWhere('r')}
        DELETE r
        `,
        {
          sourceId: edge.sourceId,
          fromId: fromComponentVersionId,
          ...matchKeys,
        },
      );
      if (edge.sourceId === toComponentVersionId) continue;
      const existing = await execute(
        `
        MATCH (:ComponentVersion {id: $sourceId})-[r:DEPENDS_ON]->(:ComponentVersion {id: $toId})
        WHERE ${dependsOnMatchKeysWhere('r')}
        RETURN count(*) AS value
        `,
        {
          sourceId: edge.sourceId,
          toId: toComponentVersionId,
          ...matchKeys,
        },
      );
      if (Number(existing.records[0]?.get('value') ?? 0) > 0) continue;
      await this.createDependsOnWithContext(edge.sourceId, toComponentVersionId, edge.context, run);
    }
  }

  private async readIncomingDependsOnForRaise(
    componentVersionId: string,
    applicationId: string,
    featureVersionId: string,
    run?: Neo4jRun,
  ): Promise<ReadonlyArray<{ sourceId: string; context: DependsOnContextDto }>> {
    const execute: Neo4jRun = run ?? ((query, parameters) => this.neo4jService.read(query, parameters));
    const result = await execute(
      `
      MATCH (source:ComponentVersion)-[r:DEPENDS_ON]->(cv:ComponentVersion {id: $componentVersionId})
      RETURN source.id AS sourceId, properties(r) AS context
      `,
      { componentVersionId },
    );
    return result.records
      .map((record) => {
        const sourceId = record.get('sourceId');
        const context = parseDependsOnContext(record.get('context'));
        if (
          typeof sourceId !== 'string' ||
          !isRaiseDependsOnIncomingEdge(context, applicationId, featureVersionId)
        ) {
          return null;
        }
        return { sourceId, context };
      })
      .filter((row): row is { sourceId: string; context: DependsOnContextDto } => row !== null);
  }

  private async readOutgoingDependsOnForRaise(
    componentVersionId: string,
    applicationId: string,
    featureVersionId: string,
    run?: Neo4jRun,
  ): Promise<ReadonlyArray<{ targetId: string; context: DependsOnContextDto }>> {
    const execute: Neo4jRun = run ?? ((query, parameters) => this.neo4jService.read(query, parameters));
    const result = await execute(
      `
      MATCH (cv:ComponentVersion {id: $componentVersionId})-[r:DEPENDS_ON]->(target:ComponentVersion)
      RETURN target.id AS targetId, properties(r) AS context
      `,
      { componentVersionId },
    );
    return result.records
      .map((record) => {
        const targetId = record.get('targetId');
        const context = parseDependsOnContext(record.get('context'));
        if (
          typeof targetId !== 'string' ||
          !isRaiseDependsOnSourceEdge(context, applicationId, featureVersionId)
        ) {
          return null;
        }
        return { targetId, context };
      })
      .filter((row): row is { targetId: string; context: DependsOnContextDto } => row !== null);
  }

  private async deleteOutgoingDependsOnForRaise(
    componentVersionId: string,
    applicationId: string,
    featureVersionId: string,
    run?: Neo4jRun,
  ) {
    const write: Neo4jRun = run ?? ((query, parameters) => this.neo4jService.write(query, parameters));
    const edges = await this.readOutgoingDependsOnForRaise(
      componentVersionId,
      applicationId,
      featureVersionId,
      run,
    );
    for (const edge of edges) {
      await write(
        `
        MATCH (cv:ComponentVersion {id: $componentVersionId})-[r:DEPENDS_ON]->(target:ComponentVersion {id: $targetId})
        WHERE ${dependsOnMatchKeysWhere('r')}
        DELETE r
        `,
        {
          componentVersionId,
          targetId: edge.targetId,
          ...dependsOnMatchKeyParams(edge.context),
        },
      );
    }
  }

  private async rewriteOutgoingDependsOnFeatureVersion(
    componentVersionId: string,
    applicationId: string,
    featureVersionId: string,
    run?: Neo4jRun,
  ) {
    const write: Neo4jRun = run ?? ((query, parameters) => this.neo4jService.write(query, parameters));
    const edges = await this.readOutgoingDependsOnForRaise(
      componentVersionId,
      applicationId,
      featureVersionId,
      run,
    );
    for (const edge of edges) {
      const context = buildRaisedDependsOnContext(edge.context, featureVersionId, applicationId);
      if (dependsOnContextsEqual(context, edge.context)) continue;
      await write(
        `
        MATCH (cv:ComponentVersion {id: $componentVersionId})-[r:DEPENDS_ON]->(target:ComponentVersion {id: $targetId})
        WHERE ${dependsOnMatchKeysWhere('r')}
        SET r += $props
        `,
        {
          componentVersionId,
          targetId: edge.targetId,
          ...dependsOnMatchKeyParams(edge.context),
          props: dependsOnContextProps(context),
        },
      );
    }
  }

  private async createDependsOnWithContext(
    sourceComponentVersionId: string,
    targetComponentVersionId: string,
    context: DependsOnContextDto,
    run?: Neo4jRun,
  ) {
    const write: Neo4jRun = run ?? ((query, parameters) => this.neo4jService.write(query, parameters));
    await write(
      `
      MATCH (from:ComponentVersion {id: $source})
      MATCH (to:ComponentVersion {id: $target})
      WHERE from <> to
      CREATE (from)-[:DEPENDS_ON $props]->(to)
      `,
      {
        source: sourceComponentVersionId,
        target: targetComponentVersionId,
        props: dependsOnContextProps(context),
      },
    );
  }
}
