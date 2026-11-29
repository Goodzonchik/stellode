import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { requireGraphNode } from '../common/graph-helpers';
import { resolveComponentOrFeatureVersionString } from '../common/parent-version-uniqueness';
import { removeFeatureVersionDraft } from '../common/feature-version-draft-delete';
import {
  allowedTargetsFeatureVersion,
  FeatureVersionReadinessReason,
  parseVersionStatus,
  VersionStatus,
  type VersionStatus as VersionStatusType,
} from '@stellode/models';
import { Neo4jService } from '../neo4j/neo4j.service';
import type {
  CheckFeatureVersionReadyResult,
  CreateFeatureVersionBodyDto,
  FeatureComponentVersionBinding,
  PublishFeatureVersionDto,
} from '@stellode/models';
import {
  assertPinsCoverApplications,
  type ApplicationVersionPin,
} from './assert-pins-cover-applications';
import { collectPinApplicationIds } from './collect-pin-application-ids';
import { featureVersionWithRelationsQueryBody } from './feature-version.cypher';
import {
  compareFeatureVersions,
  mapFeatureVersionRelations,
  serializeFv,
} from './feature-version.mappers';
import { FeatureVersionBindingsService } from './feature-version-bindings.service';
import { FeatureVersionDependsOnService } from './feature-version-depends-on.service';
import { FeatureVersionReadinessService } from './feature-version-readiness.service';

@Injectable()
export class FeatureVersionLifecycleService {
  constructor(
    private readonly neo4jService: Neo4jService,
    private readonly bindingsService: FeatureVersionBindingsService,
    private readonly dependsOnService: FeatureVersionDependsOnService,
    private readonly readinessService: FeatureVersionReadinessService,
  ) {}

  async getFeatureVersionsByFeatureElementId(featureElementId: string) {
    const query = `
      MATCH (feature:Feature {id: $featureElementId})-[:HAS_VERSION|HAS_DRAFT]->(fv:FeatureVersion)
      WITH DISTINCT feature, fv
      ${featureVersionWithRelationsQueryBody}
    `;

    const result = await this.neo4jService.read(query, { featureElementId });
    const items = result.records.map((record) => mapFeatureVersionRelations(record));

    const readyMap = await this.readinessService.getReadyToProductionMap(
      items.map((item) => String(item.id)),
    );
    const response = items.map((item) => ({
      ...item,
      readyToProduction: readyMap.get(String(item.id)) ?? false,
    }));

    return [...response].sort(compareFeatureVersions);
  }

  async findOne(id: string) {
    const query = `
      MATCH (fv:FeatureVersion {id: $featureVersionId})
      OPTIONAL MATCH (feature:Feature)-[:HAS_VERSION|HAS_DRAFT]->(fv)
      WITH DISTINCT feature, fv
      ${featureVersionWithRelationsQueryBody}
    `;

    const result = await this.neo4jService.read(query, { featureVersionId: id });
    if (result.records.length === 0) {
      return null;
    }
    const mapped = mapFeatureVersionRelations(result.records[0]);
    const readyMap = await this.readinessService.getReadyToProductionMap([id]);
    return {
      ...mapped,
      readyToProduction: readyMap.get(id) ?? false,
    };
  }

  async create(createFeatureVersionDto: CreateFeatureVersionBodyDto) {
    const id = randomUUID();

    const precheckQuery = `
      MATCH (feature:Feature {id: $featureId})
      OPTIONAL MATCH (feature)-[:HAS_DRAFT]->(draft:FeatureVersion)
      RETURN feature.id AS featureId, count(draft) AS draftCount
    `;
    const precheckResult = await this.neo4jService.read(precheckQuery, {
      featureId: createFeatureVersionDto.featureElementId,
    });
    const precheckRecord = precheckResult.records[0];
    const hasFeature = precheckRecord !== undefined;
    const draftCount = Number(precheckRecord?.get('draftCount') ?? 0);
    if (!hasFeature) {
      throw new BadRequestException('Feature not found');
    }
    if (draftCount > 0) {
      throw new BadRequestException('Feature already has a draft version');
    }

    const versionString = await resolveComponentOrFeatureVersionString(
      this.neo4jService,
      'Feature',
      createFeatureVersionDto.featureElementId,
      createFeatureVersionDto.version,
    );

    const createQuery = `
      MATCH (feature:Feature {id: $featureId})
      WHERE NOT (feature)-[:HAS_DRAFT]->(:FeatureVersion)
      OPTIONAL MATCH (feature)-[:HAS_VERSION]->(prev:FeatureVersion)
      WITH feature, prev
      ORDER BY prev.versionNumber DESC
      WITH feature, collect(prev)[0] AS active
      CREATE (newDraft:FeatureVersion {
        id: $id,
        featureId: $featureId,
        versionNumber: coalesce(active.versionNumber, -1) + 1,
        version: $version,
        status: 'draft',
        compatibility: 'compatible',
        name: feature.name,
        type: 'featureVersion'
      })
      CREATE (feature)-[:HAS_DRAFT]->(newDraft)
      FOREACH (previousVersion IN CASE WHEN active IS NULL THEN [] ELSE [active] END |
        CREATE (newDraft)-[:INHERITED]->(previousVersion)
      )
      RETURN newDraft
    `;

    const result = await this.neo4jService.write(createQuery, {
      featureId: createFeatureVersionDto.featureElementId,
      id,
      version: versionString,
    });
    if (result.records.length === 0) {
      throw new BadRequestException(
        'Create failed: feature is missing or already has a draft version',
      );
    }
    requireGraphNode(result.records[0]?.get('newDraft'));

    const inheritedCvQuery = `
      MATCH (:FeatureVersion {id: $featureVersionId})-[:INHERITED]->(:FeatureVersion)
        -[uses:USES_COMPONENT_VERSION]->(cv:ComponentVersion)
      RETURN DISTINCT cv.id AS componentVersionId, uses.applicationId AS applicationId
    `;
    const inheritedRow = await this.neo4jService.read(inheritedCvQuery, { featureVersionId: id });
    const inheritedBindings: FeatureComponentVersionBinding[] = inheritedRow.records
      .map((record) => ({
        componentVersionId: String(record.get('componentVersionId') ?? ''),
        applicationId: String(record.get('applicationId') ?? ''),
      }))
      .filter((row) => row.componentVersionId.length > 0 && row.applicationId.length > 0);

    if (inheritedBindings.length > 0) {
      await this.bindingsService.appendUsesComponentVersionsNoResolve(id, inheritedBindings);
    }
    await this.dependsOnService.inheritDependsOnFromPreviousFeatureVersion(id);

    return this.findOne(id);
  }

  async publish(createFeatureVersionDto: PublishFeatureVersionDto) {
    const loaded = await this.readinessService.loadBindingReadiness(
      createFeatureVersionDto.featureVersionId,
    );
    if (loaded.bindings.length === 0) {
      throw new BadRequestException('Нет связанных компонентов');
    }
    if (!loaded.readyToProduction) {
      throw new BadRequestException(
        'Нельзя активировать фичу. Нажмите «Проверить готовность», чтобы увидеть детали',
      );
    }

    const pins = await this.resolveApplicationVersionPins(
      createFeatureVersionDto.featureVersionId,
    );

    const query = `
      MATCH (feature:Feature)-[:HAS_DRAFT]->(draft:FeatureVersion {id: $featureVersionId, status: 'draft'})
      WITH DISTINCT feature, draft
      OPTIONAL MATCH (feature)-[:HAS_VERSION]->(prev:FeatureVersion {status: 'active'})
        WHERE prev.id <> $featureVersionId
      SET prev.status = 'unactive'
      WITH DISTINCT feature, draft
      SET draft.status = 'active'
      WITH feature, draft
      OPTIONAL MATCH (draft)<-[draftLink:HAS_DRAFT]-()
      DELETE draftLink
      WITH DISTINCT feature, draft
      CREATE (feature)-[:HAS_VERSION]->(draft)
      WITH draft
      OPTIONAL MATCH (draft)-[existingPin:PINNED_TO_APPLICATION_VERSION]->()
      DELETE existingPin
      WITH DISTINCT draft
      UNWIND $pins AS pin
      MATCH (av:ApplicationVersion {id: pin.applicationVersionId})
      CREATE (draft)-[:PINNED_TO_APPLICATION_VERSION]->(av)
      RETURN DISTINCT draft
    `;

    const result = await this.neo4jService.write(query, {
      featureVersionId: createFeatureVersionDto.featureVersionId,
      pins: pins.map((pin) => ({
        applicationId: pin.applicationId,
        applicationVersionId: pin.applicationVersionId,
      })),
    });
    if (result.records.length === 0) {
      throw new BadRequestException('Publish failed: not a draft or not linked via HAS_DRAFT');
    }
    const node = requireGraphNode(result.records[0].get('draft'));
    return serializeFv(node);
  }

  async checkReadyToProduction(featureVersionId: string): Promise<CheckFeatureVersionReadyResult> {
    const featureVersion = await this.findOne(featureVersionId);
    if (featureVersion === null) {
      throw new BadRequestException('FeatureVersion not found');
    }
    const loaded = await this.readinessService.loadBindingReadiness(featureVersionId);
    const reason =
      loaded.bindings.length === 0 ? FeatureVersionReadinessReason.NoComponentBindings : null;
    return {
      featureVersion: {
        id: String(featureVersion.id ?? featureVersionId),
        status: featureVersion.status,
        readyToProduction: featureVersion.readyToProduction === true,
      },
      readyToProduction: loaded.readyToProduction,
      reason,
      bindings: loaded.bindings,
      crossUnitBindings: loaded.crossUnitBindings,
    };
  }

  async transition(dto: { featureVersionId: string; status: VersionStatusType }) {
    const read = await this.neo4jService.read(
      `MATCH (fv:FeatureVersion {id: $featureVersionId}) RETURN fv`,
      { featureVersionId: dto.featureVersionId },
    );
    if (read.records.length === 0) {
      throw new BadRequestException('FeatureVersion not found');
    }
    const fvNode = requireGraphNode(read.records[0].get('fv'));
    const current = parseVersionStatus(fvNode.properties.status ?? fvNode.properties.state);
    if (!current) {
      throw new BadRequestException('Invalid version status');
    }

    if (!allowedTargetsFeatureVersion(current).includes(dto.status)) {
      throw new BadRequestException('Illegal status transition');
    }

    const id = dto.featureVersionId;

    if (current === VersionStatus.Draft && dto.status === VersionStatus.Active) {
      return this.publish({ featureVersionId: id });
    }

    if (current === VersionStatus.Active && dto.status === VersionStatus.Unactive) {
      const query = `
        MATCH (feature:Feature)-[:HAS_VERSION]->(fv:FeatureVersion {id: $featureVersionId})
        SET fv.status = $status
        RETURN DISTINCT fv
      `;
      const w = await this.neo4jService.write(query, {
        featureVersionId: id,
        status: dto.status,
      });
      return serializeFv(requireGraphNode(w.records[0]?.get('fv')));
    }

    if (current === VersionStatus.Active && dto.status === VersionStatus.Draft) {
      const query = `
        MATCH (feature:Feature)-[versionLink:HAS_VERSION]->(fv:FeatureVersion {id: $featureVersionId})
        WHERE NOT (feature)-[:HAS_DRAFT]->(:FeatureVersion)
        OPTIONAL MATCH (fv)-[pin:PINNED_TO_APPLICATION_VERSION]->()
        DELETE pin
        WITH DISTINCT feature, fv, versionLink
        DELETE versionLink
        SET fv.status = 'draft'
        CREATE (feature)-[:HAS_DRAFT]->(fv)
        RETURN DISTINCT fv
      `;
      const w = await this.neo4jService.write(query, { featureVersionId: id });
      if (w.records.length === 0) {
        throw new BadRequestException('Transition to draft failed: conflict or not current active');
      }
      return serializeFv(requireGraphNode(w.records[0].get('fv')));
    }

    if (current === VersionStatus.Unactive && dto.status === VersionStatus.Active) {
      await this.assertUnactiveCanActivate(id);
      const query = `
        MATCH (feature:Feature)-[:HAS_VERSION|HAS_DRAFT]->(fv:FeatureVersion {id: $featureVersionId})
        WITH DISTINCT feature, fv
        OPTIONAL MATCH (fv)<-[oldLink:HAS_VERSION|HAS_DRAFT]-()
        DELETE oldLink
        WITH DISTINCT feature, fv
        SET fv.status = 'active'
        CREATE (feature)-[:HAS_VERSION]->(fv)
        RETURN fv
      `;
      const wr = await this.neo4jService.write(query, { featureVersionId: id });
      return serializeFv(requireGraphNode(wr.records[0]?.get('fv')));
    }

    throw new BadRequestException('Unsupported transition');
  }

  async remove(id: string) {
    await removeFeatureVersionDraft(this.neo4jService, id);
    return { id };
  }

  private async resolveApplicationVersionPins(
    featureVersionId: string,
  ): Promise<readonly ApplicationVersionPin[]> {
    const requiredQuery = `
      MATCH (fv:FeatureVersion {id: $featureVersionId})
      OPTIONAL MATCH (fv)-[uses:USES_COMPONENT_VERSION]->(:ComponentVersion)
      WITH fv, collect(DISTINCT uses.applicationId) AS usesAppIds
      OPTIONAL MATCH (fv)-[:USES_COMPONENT_VERSION]->(cons:ComponentVersion)-[dep:DEPENDS_ON]->(:ComponentVersion)
      WHERE dep.consumerFeatureVersionId = fv.id
      WITH usesAppIds, collect(DISTINCT CASE
        WHEN dep IS NULL THEN null
        ELSE dep.providerApplicationId
      END) AS providerAppIds
      RETURN usesAppIds, providerAppIds
    `;
    const requiredResult = await this.neo4jService.read(requiredQuery, { featureVersionId });
    const requiredRec = requiredResult.records[0];
    const usesAppIdsRaw = requiredRec?.get('usesAppIds');
    const providerAppIdsRaw = requiredRec?.get('providerAppIds');
    const usesSources = (Array.isArray(usesAppIdsRaw) ? usesAppIdsRaw : [])
      .filter((id): id is string => typeof id === 'string')
      .map((applicationId) => ({ applicationId }));
    const providerSources = (Array.isArray(providerAppIdsRaw) ? providerAppIdsRaw : [])
      .filter((id): id is string => typeof id === 'string')
      .map((applicationId) => ({ applicationId }));
    const requiredApplicationIds = collectPinApplicationIds(usesSources, providerSources);

    const pinsQuery = `
      MATCH (fv:FeatureVersion {id: $featureVersionId})-[uses:USES_COMPONENT_VERSION]->(cv:ComponentVersion)
      MATCH (app:Application {id: uses.applicationId})-[:HAS_VERSION]->(av:ApplicationVersion {status: 'current'})
        -[:HAS_COMPONENT]->(cv)
      RETURN DISTINCT uses.applicationId AS applicationId, av.id AS applicationVersionId
      UNION
      MATCH (fv:FeatureVersion {id: $featureVersionId})-[:USES_COMPONENT_VERSION]->(cons:ComponentVersion)
        -[dep:DEPENDS_ON]->(prov:ComponentVersion)
      WHERE dep.consumerFeatureVersionId = fv.id
      WITH DISTINCT coalesce(dep.providerApplicationId, '') AS applicationId, prov
      WHERE applicationId <> ''
      MATCH (app:Application {id: applicationId})-[:HAS_VERSION]->(av:ApplicationVersion {status: 'current'})
        -[:HAS_COMPONENT]->(prov)
      RETURN DISTINCT applicationId, av.id AS applicationVersionId
    `;
    const pinsResult = await this.neo4jService.read(pinsQuery, { featureVersionId });
    const resolved: ApplicationVersionPin[] = pinsResult.records.map((record) => ({
      applicationId: String(record.get('applicationId') ?? ''),
      applicationVersionId: String(record.get('applicationVersionId') ?? ''),
    }));
    try {
      return assertPinsCoverApplications(requiredApplicationIds, resolved);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Cannot pin ApplicationVersion';
      throw new BadRequestException(message);
    }
  }

  private async assertUnactiveCanActivate(featureVersionId: string): Promise<void> {
    const result = await this.neo4jService.read(
      `
      MATCH (feature:Feature)-[:HAS_VERSION|HAS_DRAFT]->(fv:FeatureVersion {id: $featureVersionId})
      OPTIONAL MATCH (feature)-[:HAS_VERSION|HAS_DRAFT]->(other:FeatureVersion)
        WHERE other.id <> $featureVersionId
      WITH fv, collect(other) AS others
      RETURN
        any(o IN others WHERE o.status = 'active') AS hasOtherActive,
        any(o IN others WHERE o.status <> 'draft' AND toFloat(o.versionNumber) > toFloat(fv.versionNumber)) AS hasNewerNonDraft
      `,
      { featureVersionId },
    );
    if (result.records.length === 0) {
      throw new BadRequestException('FeatureVersion not linked to Feature');
    }
    const record = result.records[0];
    if (record.get('hasOtherActive') === true) {
      throw new BadRequestException('Cannot activate: Feature already has an active version');
    }
    if (record.get('hasNewerNonDraft') === true) {
      throw new BadRequestException(
        'Cannot activate: only the latest non-draft FeatureVersion can be activated',
      );
    }
  }
}
