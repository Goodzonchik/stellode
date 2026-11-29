import { BadRequestException, Injectable } from '@nestjs/common';
import {
  derivePreviewComponentVersionStatus,
  isApplicationComponentStatus,
  parseVersionStatus,
  VersionStatus,
  type ApplicationComponentStatus,
  type ReleasePreviewDto,
  type ReleasePreviewLeavingVersion,
  type ReleasePreviewResponse,
  ReleasePreviewMode,
} from '@stellode/models';
import { Neo4jService } from '../neo4j/neo4j.service';
import {
  buildHypotheticalEdgeStatuses,
  groupOtherAppEdgeStatuses,
  loadCurrentCompositionIds,
  normalizeComponents,
} from './application-version.helpers';

@Injectable()
export class ApplicationVersionPreviewService {
  constructor(private readonly neo4jService: Neo4jService) {}

  private async buildLeavingPreview(
    applicationId: string,
    leavingIds: readonly string[],
  ): Promise<{
    inThisApplication: ReleasePreviewLeavingVersion[];
    stillInOtherApps: Set<string>;
  }> {
    if (leavingIds.length === 0) {
      return { inThisApplication: [], stillInOtherApps: new Set() };
    }
    const stillQuery = `
      MATCH (av:ApplicationVersion {status: 'current'})-[:HAS_COMPONENT]->(cv:ComponentVersion)
      WHERE cv.id IN $ids AND av.applicationId <> $applicationId
      RETURN DISTINCT cv.id AS value
    `;
    const still = await this.neo4jService.read(stillQuery, {
      ids: leavingIds,
      applicationId,
    });
    const stillInOtherApps = new Set(
      still.records.map((r) => String(r.get('value') ?? '')).filter((x) => x.length > 0),
    );

    const detailQuery = `
      UNWIND $ids AS cvId
      MATCH (cv:ComponentVersion {id: cvId})
      OPTIONAL MATCH (c:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
      OPTIONAL MATCH (fv:FeatureVersion)-[uses:USES_COMPONENT_VERSION {applicationId: $applicationId}]->(cv)
      OPTIONAL MATCH (feat:Feature)-[:HAS_VERSION|HAS_DRAFT]->(fv)
      OPTIONAL MATCH (svc:Service)-[agg:AGGREGATES]->(feat)
        WHERE coalesce(agg.deleted, false) = false
      OPTIONAL MATCH (consumer:ComponentVersion)-[depIn:DEPENDS_ON]->(cv)
        WHERE depIn.consumerApplicationId = $applicationId
           OR depIn.providerApplicationId = $applicationId
      OPTIONAL MATCH (cv)-[depOut:DEPENDS_ON]->(provider:ComponentVersion)
        WHERE depOut.consumerApplicationId = $applicationId
           OR depOut.providerApplicationId = $applicationId
      RETURN cv.id AS cvId,
        cv.version AS version,
        coalesce(c.name, cv.name, '') AS componentName,
        collect(DISTINCT CASE WHEN feat IS NOT NULL AND fv IS NOT NULL THEN {
          id: feat.id, name: feat.name, featureVersionId: fv.id, componentVersionId: cv.id
        } END) AS features,
        collect(DISTINCT CASE WHEN svc IS NOT NULL THEN {id: svc.id, name: svc.name} END) AS services,
        collect(DISTINCT CASE WHEN consumer IS NOT NULL THEN {
            fromComponentVersionId: consumer.id,
            toComponentVersionId: cv.id,
            side: 'consumer'
          } END) AS dependsIn,
        collect(DISTINCT CASE WHEN provider IS NOT NULL THEN {
            fromComponentVersionId: cv.id,
            toComponentVersionId: provider.id,
            side: 'provider'
          } END) AS dependsOut
    `;
    const detail = await this.neo4jService.read(detailQuery, {
      ids: leavingIds,
      applicationId,
    });

    const inThisApplication: ReleasePreviewLeavingVersion[] = detail.records.map((record) => {
      const featuresRaw = record.get('features');
      const servicesRaw = record.get('services');
      const dependsIn = record.get('dependsIn');
      const dependsOut = record.get('dependsOut');
      const features = Array.isArray(featuresRaw)
        ? featuresRaw
            .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
            .map((x) => ({
              id: String(x.id ?? ''),
              name: String(x.name ?? ''),
              featureVersionId: String(x.featureVersionId ?? ''),
              componentVersionId: String(x.componentVersionId ?? ''),
            }))
            .filter((x) => x.id.length > 0)
        : [];
      const services = Array.isArray(servicesRaw)
        ? servicesRaw
            .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
            .map((x) => ({ id: String(x.id ?? ''), name: String(x.name ?? '') }))
            .filter((x) => x.id.length > 0)
        : [];
      const dependsOnEdges = [
        ...(Array.isArray(dependsIn) ? dependsIn : []),
        ...(Array.isArray(dependsOut) ? dependsOut : []),
      ]
        .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
        .map((x) => ({
          fromComponentVersionId: String(x.fromComponentVersionId ?? ''),
          toComponentVersionId: String(x.toComponentVersionId ?? ''),
          side: (x.side === 'provider' ? 'provider' : 'consumer') as 'consumer' | 'provider',
        }))
        .filter((x) => x.fromComponentVersionId.length > 0 && x.toComponentVersionId.length > 0);
      return {
        componentVersionId: String(record.get('cvId') ?? ''),
        version: String(record.get('version') ?? ''),
        componentName: String(record.get('componentName') ?? ''),
        features,
        services,
        dependsOnEdges,
      };
    });

    return { inThisApplication, stillInOtherApps };
  }

  private async buildGlobalLeaving(
    leavingIds: readonly string[],
    stillInOtherApps: ReadonlySet<string>,
  ): Promise<ReleasePreviewLeavingVersion[]> {
    const becomingUnactive = leavingIds.filter((id) => !stillInOtherApps.has(id));
    if (becomingUnactive.length === 0) return [];
    const query = `
      UNWIND $ids AS cvId
      MATCH (cv:ComponentVersion {id: cvId})
      OPTIONAL MATCH (c:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
      OPTIONAL MATCH (fv:FeatureVersion)-[:USES_COMPONENT_VERSION]->(cv)
      OPTIONAL MATCH (feat:Feature)-[:HAS_VERSION|HAS_DRAFT]->(fv)
      OPTIONAL MATCH (svc:Service)-[agg:AGGREGATES]->(feat)
        WHERE coalesce(agg.deleted, false) = false
      OPTIONAL MATCH (consumer:ComponentVersion)-[:DEPENDS_ON]->(cv)
      OPTIONAL MATCH (cv)-[:DEPENDS_ON]->(provider:ComponentVersion)
      RETURN cv.id AS cvId,
        cv.version AS version,
        coalesce(c.name, cv.name, '') AS componentName,
        collect(DISTINCT CASE WHEN feat IS NOT NULL AND fv IS NOT NULL THEN {
          id: feat.id, name: feat.name, featureVersionId: fv.id, componentVersionId: cv.id
        } END) AS features,
        collect(DISTINCT CASE WHEN svc IS NOT NULL THEN {id: svc.id, name: svc.name} END) AS services,
        collect(DISTINCT CASE WHEN consumer IS NOT NULL THEN {
          fromComponentVersionId: consumer.id, toComponentVersionId: cv.id, side: 'consumer'
        } END) AS dependsIn,
        collect(DISTINCT CASE WHEN provider IS NOT NULL THEN {
          fromComponentVersionId: cv.id, toComponentVersionId: provider.id, side: 'provider'
        } END) AS dependsOut
    `;
    const result = await this.neo4jService.read(query, { ids: becomingUnactive });
    return result.records.map((record) => {
      const featuresRaw = record.get('features');
      const servicesRaw = record.get('services');
      const dependsIn = record.get('dependsIn');
      const dependsOut = record.get('dependsOut');
      return {
        componentVersionId: String(record.get('cvId') ?? ''),
        version: String(record.get('version') ?? ''),
        componentName: String(record.get('componentName') ?? ''),
        features: Array.isArray(featuresRaw)
          ? featuresRaw
              .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
              .map((x) => ({
                id: String(x.id ?? ''),
                name: String(x.name ?? ''),
                featureVersionId: String(x.featureVersionId ?? ''),
                componentVersionId: String(x.componentVersionId ?? ''),
              }))
              .filter((x) => x.id.length > 0)
          : [],
        services: Array.isArray(servicesRaw)
          ? servicesRaw
              .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
              .map((x) => ({ id: String(x.id ?? ''), name: String(x.name ?? '') }))
              .filter((x) => x.id.length > 0)
          : [],
        dependsOnEdges: [
          ...(Array.isArray(dependsIn) ? dependsIn : []),
          ...(Array.isArray(dependsOut) ? dependsOut : []),
        ]
          .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
          .map((x) => ({
            fromComponentVersionId: String(x.fromComponentVersionId ?? ''),
            toComponentVersionId: String(x.toComponentVersionId ?? ''),
            side: (x.side === 'provider' ? 'provider' : 'consumer') as 'consumer' | 'provider',
          }))
          .filter((x) => x.fromComponentVersionId.length > 0),
      };
    });
  }

  async releasePreview(dto: ReleasePreviewDto): Promise<ReleasePreviewResponse> {
    if (!dto.applicationId) {
      throw new BadRequestException('applicationId is required');
    }
    if (dto.mode !== ReleasePreviewMode.Release && dto.mode !== ReleasePreviewMode.Revert) {
      throw new BadRequestException('mode must be release or revert');
    }

    let currentIds: string[] = [];
    let nextIds: string[] = [];
    let nextStatuses = new Map<string, ApplicationComponentStatus>();
    const sourceId = dto.sourceApplicationVersionId?.trim() ?? '';

    if (dto.mode === ReleasePreviewMode.Release) {
      const components = normalizeComponents(dto.components);
      if (components.length === 0) {
        throw new BadRequestException('components must not be empty for release preview');
      }
      nextIds = components.map((c) => c.componentVersionId);
      nextStatuses = new Map(components.map((c) => [c.componentVersionId, c.status]));
      if (sourceId) {
        currentIds = await loadCurrentCompositionIds(this.neo4jService, sourceId);
      }
    } else {
      if (!sourceId) {
        throw new BadRequestException('sourceApplicationVersionId is required for revert preview');
      }
      currentIds = await loadCurrentCompositionIds(this.neo4jService, sourceId);
      const resolveQuery = `
        MATCH (:Application {id: $applicationId})-[:HAS_VERSION]->(:ApplicationVersion {id: $sourceId, status: 'current'})
          -[:INHERITED]->(prev:ApplicationVersion)
        MATCH (prev)-[hc:HAS_COMPONENT]->(cv:ComponentVersion)
        RETURN cv.id AS id, hc.status AS status
      `;
      const snap = await this.neo4jService.read(resolveQuery, {
        applicationId: dto.applicationId,
        sourceId,
      });
      nextIds = snap.records.map((r) => String(r.get('id') ?? '')).filter((x) => x.length > 0);
      nextStatuses = new Map(
        snap.records
          .map((r) => {
            const id = String(r.get('id') ?? '');
            const status = String(r.get('status') ?? '');
            return [id, status] as const;
          })
          .filter(
            (pair): pair is readonly [string, ApplicationComponentStatus] =>
              pair[0].length > 0 && isApplicationComponentStatus(pair[1]),
          ),
      );
    }

    const leavingIds = currentIds.filter((id) => !nextIds.includes(id));
    const { inThisApplication, stillInOtherApps } = await this.buildLeavingPreview(
      dto.applicationId,
      leavingIds,
    );
    const global = await this.buildGlobalLeaving(leavingIds, stillInOtherApps);

    const affectedIds = [...new Set([...currentIds, ...nextIds])];
    const otherAppEdges = await this.loadOtherAppEdgeStatuses(
      dto.applicationId,
      affectedIds,
    );
    const edgesAfterOperation = buildHypotheticalEdgeStatuses(
      affectedIds,
      otherAppEdges,
      nextIds,
      nextStatuses,
    );

    const statusQuery = `
      UNWIND $ids AS cvId
      MATCH (cv:ComponentVersion {id: cvId})
      OPTIONAL MATCH (c:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
      RETURN cv.id AS id, cv.version AS version, cv.status AS status,
        coalesce(c.name, cv.name, '') AS componentName
    `;
    const statusRows = await this.neo4jService.read(statusQuery, { ids: affectedIds });
    const nextIdSet = new Set(nextIds);
    const globalStatusChanges = statusRows.records
      .map((record) => {
        const id = String(record.get('id') ?? '');
        const fromStatus =
          parseVersionStatus(record.get('status')) ?? VersionStatus.Unactive;
        const toStatus = derivePreviewComponentVersionStatus(
          fromStatus,
          nextIdSet.has(id),
          edgesAfterOperation.get(id) ?? [],
        );
        if (toStatus === fromStatus) return null;
        return {
          componentVersionId: id,
          version: String(record.get('version') ?? ''),
          componentName: String(record.get('componentName') ?? ''),
          fromStatus,
          toStatus,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    return { inThisApplication, global, globalStatusChanges };
  }

  private async loadOtherAppEdgeStatuses(
    applicationId: string,
    componentVersionIds: readonly string[],
  ): Promise<Map<string, ApplicationComponentStatus[]>> {
    if (componentVersionIds.length === 0) return new Map();
    const query = `
      UNWIND $ids AS cvId
      MATCH (av:ApplicationVersion {status: 'current'})-[hc:HAS_COMPONENT]->(cv:ComponentVersion {id: cvId})
      WHERE av.applicationId <> $applicationId
      RETURN cv.id AS id, hc.status AS status
    `;
    const result = await this.neo4jService.read(query, {
      ids: componentVersionIds,
      applicationId,
    });
    return groupOtherAppEdgeStatuses(
      result.records.map((record) => ({
        id: String(record.get('id') ?? ''),
        status: String(record.get('status') ?? ''),
      })),
    );
  }
}
