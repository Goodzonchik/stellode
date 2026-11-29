import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { resolveComponentOrVersionToVersionId } from '../common/resolve-component-or-version-to-version-id';
import { parseVersionStatus, VersionStatus, type VersionStatus as VersionStatusType } from '@stellode/models';
import { ComponentVersionService } from '../component-version/component-version.service';
import { Neo4jService, type Neo4jRun } from '../neo4j/neo4j.service';
import type {
  FeatureComponentVersionBinding,
  RaiseFeatureComponentVersionDto,
  RaiseFeatureComponentVersionResult,
} from '@stellode/models';
import {
  assertUsesComponentVersionTargetsAllowed,
  collectedStrings,
} from './feature-version.mappers';
import { FeatureVersionDependsOnService } from './feature-version-depends-on.service';

const RAISE_TARGET_STATUSES = new Set<string>([
  VersionStatus.Draft,
  VersionStatus.Active,
  VersionStatus.Deprecated,
]);

@Injectable()
export class FeatureVersionBindingsService {
  constructor(
    private readonly neo4jService: Neo4jService,
    private readonly componentVersionService: ComponentVersionService,
    private readonly dependsOnService: FeatureVersionDependsOnService,
  ) {}

  async appendUsesComponentVersionsNoResolve(
    featureVersionId: string,
    bindings: FeatureComponentVersionBinding[],
  ) {
    await this.assertDraftUsesBindingsAllowed(featureVersionId);
    if (bindings.length === 0) return;

    const bindingContext = await this.loadUsesBindingContext(featureVersionId);
    await this.validateUsesTargetsForUnit(
      featureVersionId,
      bindingContext,
      bindings,
      'appendUsesComponentVersionsNoResolve',
    );

    const linked = await this.readLinkedBindings(featureVersionId);
    const toLink = bindings.filter((binding) => !linked.has(this.bindingKey(binding)));
    await this.addUsesEdgesWhereMissing(featureVersionId, toLink);
  }

  async raiseComponentVersion(
    dto: RaiseFeatureComponentVersionDto,
  ): Promise<RaiseFeatureComponentVersionResult> {
    const featureVersionId = dto.featureVersionId.trim();
    const fromComponentVersionId = dto.fromComponentVersionId.trim();
    const applicationId = dto.applicationId.trim();
    const toComponentVersionIdRaw = dto.toComponentVersionId?.trim();
    if (!featureVersionId || !fromComponentVersionId || !applicationId) {
      throw new BadRequestException(
        'raise-component-version: featureVersionId, fromComponentVersionId and applicationId are required',
      );
    }

    await this.assertDraftUsesBindingsAllowed(featureVersionId);
    await this.assertUsesBindingExists(featureVersionId, fromComponentVersionId, applicationId);

    const fromMeta = await this.loadComponentVersionRaiseMeta(fromComponentVersionId);
    if (fromMeta.status === VersionStatus.Draft && !toComponentVersionIdRaw) {
      throw new BadRequestException(
        'raise-component-version: cannot create a new draft while fromComponentVersion is already draft',
      );
    }

    if (toComponentVersionIdRaw) {
      await this.assertRaiseTargetVersion(fromMeta, toComponentVersionIdRaw);
    }

    return this.neo4jService.writeInTransaction(async (run) => {
      let toComponentVersionId: string;
      let createdComponentVersion = false;
      if (toComponentVersionIdRaw) {
        toComponentVersionId = toComponentVersionIdRaw;
      } else {
        try {
          const created = await this.componentVersionService.create(
            { componentElementId: fromMeta.componentId },
            run,
          );
          toComponentVersionId = String(created.id);
          createdComponentVersion = true;
        } catch (error) {
          if (
            error instanceof BadRequestException &&
            String(error.message).includes('already has a draft')
          ) {
            throw new ConflictException(error.message);
          }
          throw error;
        }
      }

      await this.patchUsesComponentVersions(
        featureVersionId,
        [{ componentVersionId: toComponentVersionId, applicationId }],
        [{ componentVersionId: fromComponentVersionId, applicationId }],
        run,
      );
      await this.dependsOnService.syncOutgoingDependsOnForApplication(
        fromComponentVersionId,
        toComponentVersionId,
        applicationId,
        featureVersionId,
        run,
      );
      await this.dependsOnService.retargetIncomingDependsOnForRaise(
        fromComponentVersionId,
        toComponentVersionId,
        applicationId,
        featureVersionId,
        run,
      );

      return {
        fromComponentVersionId,
        toComponentVersionId,
        applicationId,
        createdComponentVersion,
      };
    });
  }

  async patchUsesComponentVersions(
    featureVersionId: string,
    addBindingsRaw: FeatureComponentVersionBinding[],
    removeBindingsRaw: FeatureComponentVersionBinding[],
    run?: Neo4jRun,
  ): Promise<void> {
    if (addBindingsRaw.length === 0 && removeBindingsRaw.length === 0) {
      throw new BadRequestException(
        'patchUsesComponentVersions: add or remove bindings must be non-empty',
      );
    }

    await this.assertDraftUsesBindingsAllowed(featureVersionId);
    const write: Neo4jRun = run ?? ((query, parameters) => this.neo4jService.write(query, parameters));

    const resolveBinding = async (
      binding: FeatureComponentVersionBinding,
    ): Promise<FeatureComponentVersionBinding | null> => {
      const applicationId = binding.applicationId.trim();
      if (!applicationId) return null;
      const resolved = await resolveComponentOrVersionToVersionId(
        this.neo4jService,
        binding.componentVersionId,
        run,
      );
      if (!resolved) return null;
      return { componentVersionId: resolved, applicationId };
    };

    const addResolved = await Promise.all(addBindingsRaw.map(resolveBinding));
    const removeResolved = await Promise.all(removeBindingsRaw.map(resolveBinding));
    if (addResolved.some((row) => row === null) || removeResolved.some((row) => row === null)) {
      throw new BadRequestException(
        'patchUsesComponentVersions: unknown Component/ComponentVersion id or missing applicationId',
      );
    }
    const addBindings = [
      ...new Map(
        addResolved
          .filter((row): row is FeatureComponentVersionBinding => row !== null)
          .map((row) => [this.bindingKey(row), row]),
      ).values(),
    ];
    const removeBindings = [
      ...new Map(
        removeResolved
          .filter((row): row is FeatureComponentVersionBinding => row !== null)
          .map((row) => [this.bindingKey(row), row]),
      ).values(),
    ];

    for (const binding of removeBindings) {
      const dropQuery = `
        MATCH (:FeatureVersion {id: $featureVersionId})-[usesLink:USES_COMPONENT_VERSION {applicationId: $applicationId}]->(cv:ComponentVersion {id: $componentVersionId})
        DELETE usesLink
      `;
      await write(dropQuery, {
        featureVersionId,
        componentVersionId: binding.componentVersionId,
        applicationId: binding.applicationId,
      });
    }

    if (addBindings.length === 0) {
      return;
    }

    const bindingContext = await this.loadUsesBindingContext(featureVersionId, run);
    const linked = await this.readLinkedBindings(featureVersionId, run);
    const hasDuplicate = addBindings.some((binding) => linked.has(this.bindingKey(binding)));
    if (hasDuplicate) {
      throw new BadRequestException(
        'Такая версия компонента уже добавлена в это приложение',
      );
    }

    await this.validateUsesTargetsForUnit(
      featureVersionId,
      bindingContext,
      addBindings,
      'patchUsesComponentVersions',
      run,
    );
    await this.addUsesEdgesWhereMissing(featureVersionId, addBindings, run);
  }

  private bindingKey = (binding: FeatureComponentVersionBinding): string =>
    `${binding.componentVersionId}::${binding.applicationId}`;

  private async assertDraftUsesBindingsAllowed(featureVersionId: string) {
    const fvRead = await this.neo4jService.read(
      `MATCH (fv:FeatureVersion {id: $featureVersionId}) RETURN fv.status AS value`,
      { featureVersionId },
    );
    const fvStatus = parseVersionStatus(fvRead.records[0]?.get('value'));
    if (!fvStatus) {
      throw new BadRequestException('FeatureVersion not found');
    }
    if (fvStatus !== VersionStatus.Draft) {
      throw new BadRequestException(
        'Привязки компонентов FeatureVersion можно менять только в статусе draft',
      );
    }
  }

  private async assertUsesBindingExists(
    featureVersionId: string,
    componentVersionId: string,
    applicationId: string,
  ) {
    const result = await this.neo4jService.read(
      `
      MATCH (:FeatureVersion {id: $featureVersionId})
        -[:USES_COMPONENT_VERSION {applicationId: $applicationId}]->
        (:ComponentVersion {id: $componentVersionId})
      RETURN count(*) AS value
      `,
      { featureVersionId, componentVersionId, applicationId },
    );
    if (Number(result.records[0]?.get('value') ?? 0) === 0) {
      throw new BadRequestException(
        'raise-component-version: USES_COMPONENT_VERSION binding not found for fromComponentVersionId and applicationId',
      );
    }
  }

  private async loadComponentVersionRaiseMeta(componentVersionId: string): Promise<{
    componentId: string;
    versionNumber: number;
    status: VersionStatusType;
  }> {
    const result = await this.neo4jService.read(
      `
      MATCH (cv:ComponentVersion {id: $componentVersionId})
      RETURN cv.componentId AS componentId, cv.versionNumber AS versionNumber, cv.status AS status
      `,
      { componentVersionId },
    );
    const record = result.records[0];
    const componentId = record?.get('componentId');
    const status = parseVersionStatus(record?.get('status'));
    if (typeof componentId !== 'string' || !status) {
      throw new BadRequestException('raise-component-version: fromComponentVersionId not found');
    }
    return {
      componentId,
      versionNumber: Number(record?.get('versionNumber') ?? -1),
      status,
    };
  }

  private async assertRaiseTargetVersion(
    fromMeta: { componentId: string; versionNumber: number },
    toComponentVersionId: string,
  ) {
    const result = await this.neo4jService.read(
      `
      MATCH (cv:ComponentVersion {id: $toComponentVersionId})
      RETURN cv.componentId AS componentId, cv.versionNumber AS versionNumber, cv.status AS status
      `,
      { toComponentVersionId },
    );
    const record = result.records[0];
    const componentId = record?.get('componentId');
    const status = parseVersionStatus(record?.get('status'));
    const versionNumber = Number(record?.get('versionNumber') ?? -1);
    if (typeof componentId !== 'string' || !status) {
      throw new BadRequestException('raise-component-version: toComponentVersionId not found');
    }
    if (componentId !== fromMeta.componentId) {
      throw new BadRequestException(
        'raise-component-version: toComponentVersionId must belong to the same Component',
      );
    }
    if (!RAISE_TARGET_STATUSES.has(status)) {
      throw new BadRequestException(
        'raise-component-version: toComponentVersionId status must be draft, active or deprecated',
      );
    }
    if (!(versionNumber > fromMeta.versionNumber)) {
      throw new BadRequestException(
        'raise-component-version: toComponentVersionId must be newer than fromComponentVersionId',
      );
    }
  }

  private async loadUsesBindingContext(
    featureVersionId: string,
    run?: Neo4jRun,
  ): Promise<{
    unitId: string;
    inheritedComponentIds: Set<string>;
  }> {
    const execute: Neo4jRun = run ?? ((query, parameters) => this.neo4jService.read(query, parameters));
    const unitQuery = `
      MATCH (feature:Feature)-[:HAS_VERSION|HAS_DRAFT]->(:FeatureVersion {id: $featureVersionId})
      RETURN feature.unitId AS value
      LIMIT 1
    `;
    const tidRow = await execute(unitQuery, { featureVersionId });
    const unitId = tidRow.records[0]?.get('value');
    if (typeof unitId !== 'string') {
      throw new BadRequestException('FeatureVersion not found');
    }

    const inheritedQuery = `
      MATCH (:FeatureVersion {id: $featureVersionId})-[:INHERITED]->(:FeatureVersion)
        -[:USES_COMPONENT_VERSION]->(cv:ComponentVersion)
      RETURN DISTINCT cv.componentId AS value
    `;
    const inhRow = await execute(inheritedQuery, { featureVersionId });
    const inheritedComponentIds = new Set<string>(collectedStrings(inhRow.records));

    return { unitId, inheritedComponentIds };
  }

  private async validateUsesTargetsForUnit(
    featureVersionId: string,
    bindingContext: { unitId: string; inheritedComponentIds: Set<string> },
    bindings: FeatureComponentVersionBinding[],
    errorPrefix: string,
    run?: Neo4jRun,
  ) {
    const execute: Neo4jRun = run ?? ((query, parameters) => this.neo4jService.read(query, parameters));
    const cvIds = [...new Set(bindings.map((b) => b.componentVersionId))];
    const validateQuery = `
      MATCH (cv:ComponentVersion {unitId: $unitId})
      WHERE cv.id IN $componentVersionIds
      WITH DISTINCT cv
      OPTIONAL MATCH (av:ApplicationVersion {status: 'current'})-[hc:HAS_COMPONENT]->(cv)
      RETURN cv.id AS id, cv.componentId AS componentId, cv.status AS status,
        collect(DISTINCT {applicationId: av.applicationId, status: hc.status}) AS appEdges
    `;
    const vr = await execute(validateQuery, {
      unitId: bindingContext.unitId,
      componentVersionIds: cvIds,
    });
    if (vr.records.length !== cvIds.length) {
      throw new BadRequestException(
        `${errorPrefix}: некорректные цели или несовпадение юнита для FeatureVersion ${featureVersionId}`,
      );
    }

    const appCheck = `
      UNWIND $applicationIds AS applicationId
      MATCH (app:Application {id: applicationId, unitId: $unitId})
      RETURN app.id AS value
    `;
    const applicationIds = [...new Set(bindings.map((b) => b.applicationId))];
    const apps = await execute(appCheck, {
      unitId: bindingContext.unitId,
      applicationIds,
    });
    if (apps.records.length !== applicationIds.length) {
      throw new BadRequestException(
        `${errorPrefix}: applicationId must belong to the same unit as FeatureVersion ${featureVersionId}`,
      );
    }

    const byCv = new Map(
      vr.records.map((record) => [
        String(record.get('id') ?? ''),
        {
          componentId: String(record.get('componentId') ?? ''),
          rawStatus: record.get('status'),
          appEdges: Array.isArray(record.get('appEdges'))
            ? (record.get('appEdges') as Array<Record<string, unknown>>)
            : [],
        },
      ]),
    );

    const targets = bindings.map((binding) => {
      const cv = byCv.get(binding.componentVersionId);
      if (!cv) {
        throw new BadRequestException(
          `${errorPrefix}: некорректные цели или несовпадение юнита для FeatureVersion ${featureVersionId}`,
        );
      }
      const edge = cv.appEdges.find(
        (row) => String(row.applicationId ?? '') === binding.applicationId,
      );
      const effectiveStatus = edge?.status ?? cv.rawStatus;
      return { rawStatus: effectiveStatus, componentId: cv.componentId };
    });
    assertUsesComponentVersionTargetsAllowed(targets, bindingContext.inheritedComponentIds);
  }

  private async readLinkedBindings(
    featureVersionId: string,
    run?: Neo4jRun,
  ): Promise<ReadonlySet<string>> {
    const execute: Neo4jRun = run ?? ((query, parameters) => this.neo4jService.read(query, parameters));
    const query = `
      MATCH (:FeatureVersion {id: $featureVersionId})-[uses:USES_COMPONENT_VERSION]->(cv:ComponentVersion)
      RETURN cv.id AS componentVersionId, uses.applicationId AS applicationId
    `;
    const row = await execute(query, { featureVersionId });
    return new Set(
      row.records
        .map((record) => ({
          componentVersionId: String(record.get('componentVersionId') ?? ''),
          applicationId: String(record.get('applicationId') ?? ''),
        }))
        .filter((binding) => binding.componentVersionId.length > 0 && binding.applicationId.length > 0)
        .map((binding) => this.bindingKey(binding)),
    );
  }

  private async addUsesEdgesWhereMissing(
    featureVersionId: string,
    bindings: FeatureComponentVersionBinding[],
    run?: Neo4jRun,
  ) {
    const write: Neo4jRun = run ?? ((query, parameters) => this.neo4jService.write(query, parameters));
    for (const binding of bindings) {
      const linkQuery = `
        MATCH (fv:FeatureVersion {id: $featureVersionId}), (cv:ComponentVersion {id: $componentVersionId})
        CREATE (fv)-[:USES_COMPONENT_VERSION {id: $edgeId, applicationId: $applicationId}]->(cv)
      `;
      await write(linkQuery, {
        featureVersionId,
        componentVersionId: binding.componentVersionId,
        applicationId: binding.applicationId,
        edgeId: randomUUID(),
      });
    }
  }
}
