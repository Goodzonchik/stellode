import type { GraphQueryResult, Neo4jService } from '../../neo4j/neo4j.service';
import { activeAggregates } from '../cypher/aggregates';
import {
  dependsMatchForCvSet,
  dependsMatchForFeatureVersion,
} from '../cypher/depends-on';
import { foldResults } from '../cypher/fold';
import { rel } from '../cypher/rel';

export const dependsOnForCvSet = (
  neo4jService: Neo4jService,
  cvIds: readonly string[],
): Promise<GraphQueryResult> => {
  const dependsMatch = dependsMatchForCvSet();
  return neo4jService.read(
    `${dependsMatch}
      RETURN a AS node, ${rel('r')} AS relationship
      UNION ALL
      ${dependsMatch}
      RETURN b AS node, null AS relationship`,
    { ids: [...cvIds] },
  );
};

export const dependsOnForFeatureVersion = (
  neo4jService: Neo4jService,
  cvIds: readonly string[],
  featureVersionId: string,
): Promise<GraphQueryResult> => {
  const dependsMatch = dependsMatchForFeatureVersion();
  return neo4jService.read(
    `${dependsMatch}
      RETURN a AS node, ${rel('r')} AS relationship
      UNION ALL
      ${dependsMatch}
      RETURN b AS node, null AS relationship`,
    { ids: [...cvIds], featureVersionId },
  );
};

export const providerApplicationsForFeatureDependsOn = (
  neo4jService: Neo4jService,
  cvIds: readonly string[],
  featureVersionId: string,
  options: { readonly usePinnedApplicationVersions: boolean } = {
    usePinnedApplicationVersions: false,
  },
): Promise<GraphQueryResult> => {
  const dependsMatch = `MATCH (a:ComponentVersion)-[r:DEPENDS_ON]->(b:ComponentVersion)
      WHERE a.id IN $ids
        AND r.consumerFeatureVersionId = $featureVersionId
        AND (coalesce(a.unitId, '') = coalesce(b.unitId, '') OR b.isPublic = true)
      WITH b, coalesce(r.providerApplicationId, '') AS appId
      WHERE appId <> ''
      MATCH (appRoot:Application {id: appId})`;
  const avJoin = options.usePinnedApplicationVersions
    ? `MATCH (fvPin:FeatureVersion {id: $featureVersionId})-[:PINNED_TO_APPLICATION_VERSION]->(av:ApplicationVersion)
      <-[ar:HAS_VERSION]-(appRoot)`
    : `MATCH (appRoot)-[ar:HAS_VERSION]->(av:ApplicationVersion {status: 'current'})`;
  const hcJoin = options.usePinnedApplicationVersions
    ? `MATCH (fvPin:FeatureVersion {id: $featureVersionId})-[:PINNED_TO_APPLICATION_VERSION]->(av:ApplicationVersion)
      <-[:HAS_VERSION]-(appRoot)
      MATCH (av)-[hc:HAS_COMPONENT]->(b)`
    : `MATCH (appRoot)-[:HAS_VERSION]->(av:ApplicationVersion {status: 'current'})-[hc:HAS_COMPONENT]->(b)`;
  return neo4jService.read(
    `${dependsMatch}
      RETURN appRoot AS node, null AS relationship
      UNION ALL
      ${dependsMatch}
      ${avJoin}
      RETURN av AS node, ${rel('ar')} AS relationship
      UNION ALL
      ${dependsMatch}
      ${hcJoin}
      RETURN null AS node, ${rel('hc')} AS relationship
      UNION ALL
      ${dependsMatch}
      MATCH (fv:FeatureVersion)-[u:USES_COMPONENT_VERSION]->(b)
      WHERE u.applicationId = appId
      RETURN null AS node, ${rel('u')} AS relationship`,
    { ids: [...cvIds], featureVersionId },
  );
};

export const componentDiagramContextAroundVersions = async (
  neo4jService: Neo4jService,
  cvIds: readonly string[],
): Promise<GraphQueryResult> => {
  const params = { ids: [...cvIds] };
  const cvMatch = `MATCH (cv:ComponentVersion) WHERE cv.id IN $ids`;
  const fvMatch = `${cvMatch}
      MATCH (fv:FeatureVersion)-[:USES_COMPONENT_VERSION]->(cv)`;
  const featureMatch = `${fvMatch}
      MATCH (f:Feature)-[fe:HAS_VERSION|HAS_DRAFT]->(fv)`;
  const aggMatch = `${featureMatch}
      MATCH (svc:Service)-[ag:AGGREGATES]->(f) WHERE ${activeAggregates('ag')}`;
  const avMatch = `${cvMatch}
      MATCH (av:ApplicationVersion {status: 'current'})-[hc:HAS_COMPONENT]->(cv)`;
  const appMatch = `${avMatch}
      MATCH (appRoot:Application)-[ar:HAS_VERSION]->(av)`;
  const parts = await Promise.all([
    neo4jService.read(
      `${cvMatch}
        MATCH (u)-[r:USES_COMPONENT_VERSION]->(cv)
        RETURN u AS node, ${rel('r')} AS relationship
        UNION ALL
        ${cvMatch}
        MATCH (u)-[r:USES_COMPONENT_VERSION]->(cv)
        RETURN cv AS node, null AS relationship`,
      params,
    ),
    neo4jService.read(
      `${featureMatch} RETURN fv AS node, null AS relationship
        UNION ALL
        ${featureMatch} RETURN null AS node, ${rel('fe')} AS relationship
        UNION ALL
        ${featureMatch} RETURN f AS node, null AS relationship`,
      params,
    ),
    neo4jService.read(
      `${aggMatch} RETURN f AS node, null AS relationship
        UNION ALL
        ${aggMatch} RETURN svc AS node, null AS relationship
        UNION ALL
        ${aggMatch} RETURN null AS node, ${rel('ag')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${avMatch} RETURN av AS node, ${rel('hc')} AS relationship
        UNION ALL
        ${avMatch} RETURN cv AS node, null AS relationship`,
      params,
    ),
    neo4jService.read(
      `${appMatch} RETURN appRoot AS node, ${rel('ar')} AS relationship
        UNION ALL
        ${appMatch} RETURN av AS node, null AS relationship`,
      params,
    ),
  ]);
  return foldResults(parts);
};

export type DiagramContextOptions = {
  readonly featureVersionId?: string;
  readonly usePinnedApplicationVersions?: boolean;
};

export const diagramContextAroundComponentVersions = async (
  neo4jService: Neo4jService,
  cvIds: readonly string[],
  options: DiagramContextOptions = {},
): Promise<GraphQueryResult> => {
  const usePinned =
    options.usePinnedApplicationVersions === true &&
    typeof options.featureVersionId === 'string' &&
    options.featureVersionId.length > 0;
  const params = {
    ids: [...cvIds],
    ...(usePinned ? { featureVersionId: options.featureVersionId } : {}),
  };
  const cvMatch = `MATCH (cv:ComponentVersion) WHERE cv.id IN $ids`;
  const componentMatch = `${cvMatch}
      MATCH (co:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)`;
  const teamMatch = `${componentMatch}
      MATCH (tm:Team)-[:MAINTAINS]->(co)`;
  const featureMatch = `${cvMatch}
      MATCH (fv:FeatureVersion)-[:USES_COMPONENT_VERSION]->(cv)
      MATCH (f:Feature)-[:HAS_VERSION|HAS_DRAFT]->(fv)`;
  const serviceMatch = `${featureMatch}
      MATCH (svc:Service)-[agg:AGGREGATES]->(f) WHERE ${activeAggregates('agg')}`;
  const avMatch = usePinned
    ? `${cvMatch}
      MATCH (fvPin:FeatureVersion {id: $featureVersionId})-[:PINNED_TO_APPLICATION_VERSION]->(av:ApplicationVersion)
        -[hc:HAS_COMPONENT]->(cv)`
    : `${cvMatch}
      MATCH (av:ApplicationVersion {status: 'current'})-[hc:HAS_COMPONENT]->(cv)`;
  const usesAppMatch = `${cvMatch}
      MATCH (fv:FeatureVersion)-[u:USES_COMPONENT_VERSION]->(cv)
      WHERE u.applicationId IS NOT NULL AND u.applicationId <> ''
      MATCH (appRoot:Application {id: u.applicationId})`;
  const usesAppVersionJoin = usePinned
    ? `MATCH (fvPin:FeatureVersion {id: $featureVersionId})-[:PINNED_TO_APPLICATION_VERSION]->(av:ApplicationVersion)
        <-[ar:HAS_VERSION]-(appRoot)`
    : `MATCH (appRoot)-[ar:HAS_VERSION]->(av:ApplicationVersion {status: 'current'})`;
  const parts = await Promise.all([
    neo4jService.read(
      `${cvMatch} RETURN cv AS node, null AS relationship`,
      params,
    ),
    neo4jService.read(
      `${usesAppMatch}
        RETURN appRoot AS node, null AS relationship
        UNION ALL
        ${usesAppMatch}
        ${usesAppVersionJoin}
        RETURN av AS node, ${rel('ar')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${cvMatch}
        MATCH (co:Component)-[r:HAS_VERSION|HAS_DRAFT]->(cv)
        RETURN co AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${componentMatch}
        MATCH (m)-[r:MAINTAINS]->(co)
        RETURN m AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${teamMatch}
        MATCH (x)-[r:HAS_TEAM]->(tm)
        RETURN null AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${teamMatch}
        MATCH (tt:Unit)-[:HAS_TEAM]->(tm)
        RETURN tt AS node, null AS relationship`,
      params,
    ),
    neo4jService.read(
      `${cvMatch}
        MATCH (u)-[r:USES_COMPONENT_VERSION]->(cv)
        RETURN u AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${cvMatch}
        MATCH (fv:FeatureVersion)-[:USES_COMPONENT_VERSION]->(cv)
        MATCH (f:Feature)-[r:HAS_VERSION|HAS_DRAFT]->(fv)
        RETURN f AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${featureMatch}
        MATCH (svc)-[ag:AGGREGATES]->(f) WHERE ${activeAggregates('ag')}
        RETURN svc AS node, ${rel('ag')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${serviceMatch}
        MATCH (t:Unit)-[pe:PROVIDES]->(svc)
        RETURN t AS node, ${rel('pe')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${avMatch}
        RETURN null AS node, ${rel('hc')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${avMatch}
        RETURN av AS node, null AS relationship`,
      params,
    ),
    neo4jService.read(
      `${avMatch}
        MATCH (appRoot)-[ar:HAS_VERSION]->(av)
        RETURN av AS node, null AS relationship
        UNION ALL
        ${avMatch}
        MATCH (appRoot)-[ar:HAS_VERSION]->(av)
        RETURN null AS node, ${rel('ar')} AS relationship
        UNION ALL
        ${avMatch}
        MATCH (appRoot:Application)-[ar:HAS_VERSION]->(av)
        RETURN appRoot AS node, null AS relationship`,
      params,
    ),
    neo4jService.read(
      `${serviceMatch}
        MATCH (svc)-[r]->(app:Application)
        RETURN app AS node, null AS relationship
        UNION ALL
        ${serviceMatch}
        MATCH (svc)-[r]->(app:Application)
        RETURN null AS node, ${rel('r')} AS relationship`,
      params,
    ),
    neo4jService.read(
      `${serviceMatch}
        MATCH (app:Application)-[r]->(svc)
        RETURN app AS node, null AS relationship
        UNION ALL
        ${serviceMatch}
        MATCH (app:Application)-[r]->(svc)
        RETURN null AS node, ${rel('r')} AS relationship`,
      params,
    ),
  ]);
  return foldResults(parts);
};
