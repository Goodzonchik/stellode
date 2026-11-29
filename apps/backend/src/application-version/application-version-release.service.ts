import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  findDuplicateActiveComponentIds,
  isApplicationComponentStatus,
  isApplicationStatusLockedToActive,
  parseVersionStatus,
  VersionStatus,
  type ReleaseApplicationDto,
  type ReleaseComponentSelectionDto,
  type RevertApplicationDto,
  type VersionStatus as VersionStatusType,
} from '@stellode/models';
import { requireGraphNode, isGraphNode } from '../common/graph-helpers';
import { resolveApplicationReleaseVersionString } from '../common/parent-version-uniqueness';
import { recomputeComponentVersionStatuses } from '../common/recompute-component-version-status';
import { Neo4jService, type Neo4jRun } from '../neo4j/neo4j.service';
import {
  loadCurrentCompositionIds,
  mapAppVersionRow,
  normalizeComponents,
} from './application-version.helpers';

@Injectable()
export class ApplicationVersionReleaseService {
  constructor(private readonly neo4jService: Neo4jService) {}

  private readonly introReleaseStatuses: ReadonlySet<VersionStatusType> = new Set([
    VersionStatus.Active,
    VersionStatus.Deprecated,
    VersionStatus.Draft,
  ]);

  private async validateDraftsLinkedForRelease(unitId: string, componentVersionIds: string[]) {
    const uniqueCvIds = [...new Set(componentVersionIds)];
    const query = `
      MATCH (cv:ComponentVersion {unitId: $unitId, status: 'draft'})
      WHERE cv.id IN $componentVersionIds
      RETURN cv.id AS id,
        coalesce(cv.componentId, '') AS componentIdProp,
        [(cv)<-[:HAS_DRAFT]-(parent:Component) | parent.id] AS parentIds
    `;
    const result = await this.neo4jService.read(query, {
      unitId,
      componentVersionIds: uniqueCvIds,
    });
    for (const row of result.records) {
      const draftId = String(row.get('id') ?? '').trim();
      if (!draftId) continue;
      const parentIdsRaw = row.get('parentIds');
      const parentIds = Array.isArray(parentIdsRaw)
        ? parentIdsRaw.map((x) => String(x ?? '')).filter((x) => x.length > 0)
        : [];
      if (parentIds.length === 0) {
        throw new BadRequestException(
          `Релиз не выполнен: каждая draft ComponentVersion в релизе должна быть связана с Component через HAS_DRAFT. componentVersionId=${draftId}`,
        );
      }
    }
  }

  private async hasInheritedPathTo(selectedId: string, targetCvId: string): Promise<boolean> {
    if (selectedId === targetCvId) return true;
    const query = `
      MATCH (start:ComponentVersion {id: $selectedId})
      RETURN EXISTS {
        MATCH (start)-[:INHERITED*1..20]->(:ComponentVersion {id: $targetCvId})
      } AS value
    `;
    const result = await this.neo4jService.read(query, { selectedId, targetCvId });
    return Boolean(result.records[0]?.get('value'));
  }

  private async validateOneSelectedRow(
    sourceApplicationVersionId: string,
    unitId: string,
    componentVersionId: string,
  ): Promise<{
    selectedId: string;
    currentCount: number;
    pathCount: number;
    selectedStatus: string;
    componentId: string;
  } | null> {
    const selQuery = `
      MATCH (cv:ComponentVersion {id: $componentVersionId, unitId: $unitId})
      RETURN cv
    `;
    const selResult = await this.neo4jService.read(selQuery, { componentVersionId, unitId });
    const selNode = selResult.records[0]?.get('value') ?? selResult.records[0]?.get('cv');
    if (!isGraphNode(selNode)) return null;
    const compId = String(selNode.properties.componentId ?? '');
    const selectedStatus = String(selNode.properties.status ?? '');
    const curQuery = `
      MATCH (av:ApplicationVersion {id: $sourceApplicationVersionId, status: 'current'})
        -[:HAS_COMPONENT]->(cv:ComponentVersion {unitId: $unitId, componentId: $componentId})
      RETURN cv.id AS value
    `;
    const curRecords = await this.neo4jService.read(curQuery, {
      sourceApplicationVersionId,
      unitId,
      componentId: compId,
    });
    const curIds = curRecords.records.map((r) => String(r.get('value') ?? '')).filter((x) => x.length > 0);
    let pathCount = 0;
    if (curIds.length > 0) {
      const anyPath = await Promise.all(
        curIds.map((curId) => this.hasInheritedPathTo(componentVersionId, curId)),
      );
      pathCount = anyPath.some(Boolean) ? 1 : 0;
    }
    return {
      selectedId: componentVersionId,
      currentCount: curIds.length,
      pathCount,
      selectedStatus,
      componentId: compId,
    };
  }

  private assertAtMostOneActivePerComponent(
    components: ReleaseComponentSelectionDto[],
    componentIdByCvId: Map<string, string>,
  ) {
    const duplicates = findDuplicateActiveComponentIds(
      components.map((row) => ({
        componentId: componentIdByCvId.get(row.componentVersionId) ?? '',
        componentVersionId: row.componentVersionId,
        applicationStatus: row.status,
      })),
    );
    if (duplicates.length > 0) {
      throw new BadRequestException(
        'Release failed: application release must include at most one active HAS_COMPONENT row per Component',
      );
    }
  }

  private async countApplicationVersions(applicationId: string): Promise<number> {
    const query = `
      MATCH (a:Application {id: $applicationId})-[:HAS_VERSION]->(av:ApplicationVersion)
      RETURN count(av) AS value
    `;
    const result = await this.neo4jService.read(query, { applicationId });
    return Number(result.records[0]?.get('value') ?? 0);
  }

  private async loadUnitId(applicationId: string): Promise<string> {
    const tidQuery = `
      MATCH (a:Application {id: $applicationId})
      RETURN a.unitId AS value
    `;
    const tidResult = await this.neo4jService.read(tidQuery, { applicationId });
    return String(tidResult.records[0]?.get('value') ?? '');
  }

  private async validateFirstReleaseSelection(
    applicationId: string,
    components: ReleaseComponentSelectionDto[],
  ): Promise<{ unitId: string; componentIdByCvId: Map<string, string> }> {
    const unitId = await this.loadUnitId(applicationId);
    if (!unitId) {
      throw new BadRequestException('Release failed: application not found or missing unitId');
    }
    const componentIdByCvId = new Map<string, string>();
    for (const row of components) {
      const selQuery = `
        MATCH (cv:ComponentVersion {id: $componentVersionId, unitId: $unitId})
        RETURN cv
      `;
      const selResult = await this.neo4jService.read(selQuery, {
        componentVersionId: row.componentVersionId,
        unitId,
      });
      const selNode = selResult.records[0]?.get('value') ?? selResult.records[0]?.get('cv');
      if (!isGraphNode(selNode)) {
        throw new BadRequestException(
          'Release failed: component versions must belong to unit and match the current application version',
        );
      }
      const compId = String(selNode.properties.componentId ?? '');
      const selectedStatus = String(selNode.properties.status ?? '');
      const status = parseVersionStatus(selectedStatus) ?? VersionStatus.Unactive;
      if (!this.introReleaseStatuses.has(status)) {
        throw new BadRequestException(
          'Релиз не выполнен: при добавлении компонента в релиз приложения статус ComponentVersion должен быть active, deprecated или draft',
        );
      }
      if (isApplicationStatusLockedToActive(status) && row.status !== VersionStatus.Active) {
        throw new BadRequestException(
          'Release failed: draft ComponentVersion rows must use application status active',
        );
      }
      componentIdByCvId.set(row.componentVersionId, compId);
    }
    this.assertAtMostOneActivePerComponent(components, componentIdByCvId);
    await this.validateDraftsLinkedForRelease(
      unitId,
      components.map((c) => c.componentVersionId),
    );
    return { unitId, componentIdByCvId };
  }

  private async validateReleaseSelection(
    dto: ReleaseApplicationDto,
    components: ReleaseComponentSelectionDto[],
  ): Promise<{ unitId: string; componentIdByCvId: Map<string, string> }> {
    const sourceApplicationVersionId = dto.sourceApplicationVersionId?.trim() ?? '';
    if (!sourceApplicationVersionId) {
      throw new BadRequestException(
        'sourceApplicationVersionId is required when application already has versions',
      );
    }
    const unitId = await this.loadUnitId(dto.applicationId);
    if (!unitId) {
      throw new BadRequestException(
        'Release failed: component versions must belong to unit and match the current application version',
      );
    }
    const avOkQuery = `
      MATCH (a:Application {id: $applicationId})
        -[:HAS_VERSION]->(av:ApplicationVersion {id: $sourceApplicationVersionId, status: 'current'})
      RETURN count(av) AS value
    `;
    const avOk = await this.neo4jService.read(avOkQuery, {
      applicationId: dto.applicationId,
      sourceApplicationVersionId,
    });
    if (Number(avOk.records[0]?.get('value') ?? 0) < 1) {
      throw new BadRequestException(
        'Release failed: component versions must belong to unit and match the current application version',
      );
    }
    const componentIdByCvId = new Map<string, string>();
    for (const row of components) {
      const selection = await this.validateOneSelectedRow(
        sourceApplicationVersionId,
        unitId,
        row.componentVersionId,
      );
      if (!selection) {
        throw new BadRequestException(
          'Release failed: component versions must belong to unit and match the current application version',
        );
      }
      if (selection.currentCount > 0 && selection.pathCount === 0) {
        throw new BadRequestException(
          'Релиз не выполнен: каждая выбранная componentVersion должна быть шагом вперёд (или той же нодой) относительно текущего релиза по INHERITED',
        );
      }
      if (selection.currentCount === 0) {
        const status =
          parseVersionStatus(selection.selectedStatus) ?? VersionStatus.Unactive;
        if (!this.introReleaseStatuses.has(status)) {
          throw new BadRequestException(
            'Релиз не выполнен: при добавлении компонента в релиз приложения статус ComponentVersion должен быть active, deprecated или draft',
          );
        }
      }
      if (
        isApplicationStatusLockedToActive(
          parseVersionStatus(selection.selectedStatus) ?? VersionStatus.Unactive,
        ) &&
        row.status !== VersionStatus.Active
      ) {
        throw new BadRequestException(
          'Release failed: draft ComponentVersion rows must use application status active',
        );
      }
      componentIdByCvId.set(row.componentVersionId, selection.componentId);
    }
    this.assertAtMostOneActivePerComponent(components, componentIdByCvId);
    await this.validateDraftsLinkedForRelease(
      unitId,
      components.map((c) => c.componentVersionId),
    );
    return { unitId, componentIdByCvId };
  }

  private async publishDraftOnRelease(
    componentVersionId: string,
    unitId: string,
    run: Neo4jRun,
  ): Promise<void> {
    const isDraftQuery = `
      MATCH (cv:ComponentVersion {id: $componentVersionId, unitId: $unitId, status: 'draft'})
      RETURN count(cv) AS value
    `;
    const isDraft = await run(isDraftQuery, { componentVersionId, unitId });
    if (Number(isDraft.records[0]?.get('value') ?? 0) === 0) return;
    const query = `
      MATCH (draft:ComponentVersion {id: $componentVersionId, unitId: $unitId, status: 'draft'})
      MATCH (c:Component)-[draftRel:HAS_DRAFT]->(draft)
      SET draft.status = 'active'
      DELETE draftRel
      WITH c, draft
      CREATE (c)-[:HAS_VERSION]->(draft)
    `;
    await run(query, { componentVersionId, unitId });
  }

  private async linkHasComponents(
    run: Neo4jRun,
    applicationVersionId: string,
    unitId: string,
    rows: ReadonlyArray<{ componentVersionId: string; status: string }>,
  ): Promise<void> {
    for (const row of rows) {
      await run(
        `
        MATCH (av:ApplicationVersion {id: $applicationVersionId})
        MATCH (cv:ComponentVersion {id: $componentVersionId, unitId: $unitId})
        CREATE (av)-[:HAS_COMPONENT {status: $status}]->(cv)
        `,
        {
          applicationVersionId,
          componentVersionId: row.componentVersionId,
          unitId,
          status: row.status,
        },
      );
    }
  }

  private async assertLinkedComponentCount(
    run: Neo4jRun,
    applicationVersionId: string,
    componentVersionIds: readonly string[],
    errorMessage: string,
  ): Promise<void> {
    if (componentVersionIds.length === 0) return;
    const linkedCount = await run(
      `
      MATCH (av:ApplicationVersion {id: $applicationVersionId})-[:HAS_COMPONENT]->(cv:ComponentVersion)
      WHERE cv.id IN $componentVersionIds
      RETURN count(DISTINCT cv) AS value
      `,
      { applicationVersionId, componentVersionIds },
    );
    if (Number(linkedCount.records[0]?.get('value') ?? 0) !== componentVersionIds.length) {
      throw new BadRequestException(errorMessage);
    }
  }

  async release(dto: ReleaseApplicationDto) {
    const components = normalizeComponents(dto.components);
    if (!dto.applicationId) {
      throw new BadRequestException('applicationId is required');
    }
    if (components.length === 0) {
      throw new BadRequestException('components must not be empty');
    }

    const versionsCount = await this.countApplicationVersions(dto.applicationId);
    const sourceRaw = dto.sourceApplicationVersionId?.trim() ?? '';
    const isFirstRelease = versionsCount === 0;

    if (isFirstRelease) {
      if (sourceRaw.length > 0) {
        throw new BadRequestException(
          'First application release must omit sourceApplicationVersionId',
        );
      }
    } else if (!sourceRaw) {
      throw new BadRequestException(
        'sourceApplicationVersionId is required when application already has versions',
      );
    }

    const validated = isFirstRelease
      ? await this.validateFirstReleaseSelection(dto.applicationId, components)
      : await this.validateReleaseSelection(
          { ...dto, sourceApplicationVersionId: sourceRaw },
          components,
        );

    const unitId = validated.unitId;
    const previousCompositionIds = isFirstRelease
      ? []
      : await loadCurrentCompositionIds(this.neo4jService, sourceRaw);

    const releaseVersionString = await resolveApplicationReleaseVersionString(
      this.neo4jService,
      dto.applicationId,
      isFirstRelease,
      sourceRaw,
      dto.version,
    );

    const nameQuery = `
      MATCH (a:Application {id: $applicationId})
      OPTIONAL MATCH (a)-[:HAS_VERSION]->(sourceAv:ApplicationVersion {id: $sourceApplicationVersionId, status: 'current'})
      RETURN a.name AS appName, sourceAv.versionNumber AS vnum
    `;
    const pre = await this.neo4jService.read(nameQuery, {
      applicationId: dto.applicationId,
      sourceApplicationVersionId: isFirstRelease ? '' : sourceRaw,
    });
    const preRow = pre.records[0];
    const appName = String(preRow?.get('appName') ?? '');
    if (!appName) {
      throw new BadRequestException('Release failed: application name missing');
    }
    let newVn = 1;
    if (!isFirstRelease) {
      const rawVn = preRow?.get('vnum');
      const vnum = typeof rawVn === 'number' ? rawVn : Number(rawVn ?? null);
      if (Number.isNaN(vnum)) {
        throw new BadRequestException(
          'Release failed: source must be current application version and component versions must belong to unit',
        );
      }
      newVn = vnum + 1;
    }

    const newId = randomUUID();
    const componentVersionIds = components.map((c) => c.componentVersionId);
    const recomputeIds = [...new Set([...previousCompositionIds, ...componentVersionIds])];
    const linkFailMessage =
      'Release failed: source must be current application version and component versions must belong to unit';

    const { avNode } = await this.neo4jService.writeInTransaction(async (run) => {
      if (isFirstRelease) {
        const created = await run(
          `
          MATCH (app:Application {id: $applicationId})
          CREATE (newAv:ApplicationVersion {
            id: $id,
            applicationId: $applicationId,
            unitId: $unitId,
            versionNumber: 1,
            version: $version,
            status: 'current',
            name: $name,
            type: 'applicationVersion'
          })
          CREATE (app)-[:HAS_VERSION]->(newAv)
          RETURN newAv
          `,
          {
            applicationId: dto.applicationId,
            id: newId,
            unitId,
            version: releaseVersionString,
            name: appName,
          },
        );
        if (created.records.length === 0) {
          throw new BadRequestException('Release failed: application not found');
        }
      } else {
        const created = await run(
          `
          MATCH (app:Application {id: $applicationId})
            -[:HAS_VERSION]->(currentAv:ApplicationVersion {id: $sourceApplicationVersionId, status: 'current'})
          SET currentAv.status = 'previous'
          CREATE (newAv:ApplicationVersion {
            id: $id,
            applicationId: $applicationId,
            unitId: $unitId,
            versionNumber: $versionNumber,
            version: $version,
            status: 'current',
            name: $name,
            type: 'applicationVersion'
          })
          CREATE (app)-[:HAS_VERSION]->(newAv)
          CREATE (newAv)-[:INHERITED]->(currentAv)
          RETURN newAv
          `,
          {
            applicationId: dto.applicationId,
            sourceApplicationVersionId: sourceRaw,
            id: newId,
            unitId,
            versionNumber: newVn,
            version: releaseVersionString,
            name: appName,
          },
        );
        if (created.records.length === 0) {
          throw new BadRequestException(linkFailMessage);
        }
      }

      await this.linkHasComponents(
        run,
        newId,
        unitId,
        components.map((row) => ({
          componentVersionId: row.componentVersionId,
          status: row.status,
        })),
      );
      await this.assertLinkedComponentCount(run, newId, componentVersionIds, linkFailMessage);

      for (const row of components) {
        await this.publishDraftOnRelease(row.componentVersionId, unitId, run);
      }

      await recomputeComponentVersionStatuses(this.neo4jService, recomputeIds, run);
      const outRead = await run(`MATCH (av:ApplicationVersion {id: $id}) RETURN av`, { id: newId });
      return {
        avNode: requireGraphNode(outRead.records[0].get('value') ?? outRead.records[0].get('av')),
      };
    });

    return mapAppVersionRow(avNode);
  }

  async revert(dto: RevertApplicationDto) {
    if (!dto.applicationId || !dto.sourceApplicationVersionId) {
      throw new BadRequestException('applicationId and sourceApplicationVersionId are required');
    }
    const resolveQuery = `
      MATCH (a:Application {id: $applicationId})
      OPTIONAL MATCH (a)-[:HAS_VERSION]->(:ApplicationVersion {id: $sourceApplicationVersionId, status: 'current'})
        -[:INHERITED]->(prev:ApplicationVersion {applicationId: $applicationId})
      RETURN prev.id AS prevId, a.unitId AS tid
      LIMIT 1
    `;
    const prevRow = await this.neo4jService.read(resolveQuery, {
      applicationId: dto.applicationId,
      sourceApplicationVersionId: dto.sourceApplicationVersionId,
    });
    const rec = prevRow.records[0];
    const prevId = String(rec?.get('prevId') ?? '');
    const unitId = String(rec?.get('tid') ?? '');
    if (!prevId || !unitId) {
      throw new BadRequestException(
        'Revert failed: source must be current application version with a previous release (INHERITED)',
      );
    }
    const snapQuery = `
      MATCH (prev:ApplicationVersion {id: $prevId, applicationId: $applicationId})
        -[hc:HAS_COMPONENT]->(cv:ComponentVersion {unitId: $unitId})
      RETURN cv.id AS value, hc.status AS status
    `;
    const snap = await this.neo4jService.read(snapQuery, {
      prevId,
      applicationId: dto.applicationId,
      unitId,
    });
    const snapRows = snap.records
      .map((r) => ({
        id: String(r.get('value') ?? ''),
        status: String(r.get('status') ?? VersionStatus.Active),
      }))
      .filter((row) => row.id.length > 0);
    const cvIds = [...new Set(snapRows.map((r) => r.id))];
    if (cvIds.length > 0) {
      const draftQuery = `
        MATCH (cv:ComponentVersion {unitId: $unitId, status: 'draft'})
        WHERE cv.id IN $componentVersionIds
        RETURN cv.id AS value
        LIMIT 1
      `;
      const draftHit = await this.neo4jService.read(draftQuery, {
        unitId,
        componentVersionIds: cvIds,
      });
      if (draftHit.records.length > 0) {
        throw new BadRequestException(
          'Revert failed: previous release snapshot must not reference draft component versions',
        );
      }
    }
    const previousCompositionIds = await loadCurrentCompositionIds(
      this.neo4jService,
      dto.sourceApplicationVersionId,
    );
    const newId = randomUUID();
    const preQuery = `
      MATCH (a:Application {id: $applicationId})
      OPTIONAL MATCH (a)-[:HAS_VERSION]->(sourceAv:ApplicationVersion {id: $sourceApplicationVersionId, status: 'current'})
      RETURN a.unitId AS unitId, a.name AS appName, sourceAv.versionNumber AS vnum
    `;
    const pre = await this.neo4jService.read(preQuery, {
      applicationId: dto.applicationId,
      sourceApplicationVersionId: dto.sourceApplicationVersionId,
    });
    const preRow = pre.records[0];
    const appName = String(preRow?.get('appName') ?? '');
    const rawVn = preRow?.get('vnum');
    const vnum = typeof rawVn === 'number' ? rawVn : Number(rawVn ?? null);
    if (Number.isNaN(vnum)) {
      throw new BadRequestException('Revert failed: source must be current application version');
    }
    const newVn = vnum + 1;
    const recomputeIds = [...new Set([...previousCompositionIds, ...cvIds])];
    const linkFailMessage = 'Revert failed: component versions must belong to application unit';
    const currentGuardMessage = 'Revert failed: source must be current application version';

    const { avNode } = await this.neo4jService.writeInTransaction(async (run) => {
      const created = await run(
        `
        MATCH (app:Application {id: $applicationId})
          -[:HAS_VERSION]->(currentAv:ApplicationVersion {id: $sourceApplicationVersionId, status: 'current'})
        SET currentAv.status = 'previous'
        CREATE (newAv:ApplicationVersion {
          id: $id,
          applicationId: $applicationId,
          unitId: $unitId,
          versionNumber: $versionNumber,
          version: $version,
          status: 'current',
          name: $name,
          type: 'applicationVersion'
        })
        CREATE (app)-[:HAS_VERSION]->(newAv)
        CREATE (newAv)-[:INHERITED]->(currentAv)
        RETURN newAv
        `,
        {
          applicationId: dto.applicationId,
          sourceApplicationVersionId: dto.sourceApplicationVersionId,
          id: newId,
          unitId,
          versionNumber: newVn,
          version: String(newVn),
          name: appName,
        },
      );
      if (created.records.length === 0) {
        throw new BadRequestException(currentGuardMessage);
      }

      await this.linkHasComponents(
        run,
        newId,
        unitId,
        snapRows.map((row) => ({
          componentVersionId: row.id,
          status: isApplicationComponentStatus(row.status) ? row.status : VersionStatus.Active,
        })),
      );
      await this.assertLinkedComponentCount(run, newId, cvIds, linkFailMessage);

      await recomputeComponentVersionStatuses(this.neo4jService, recomputeIds, run);
      const outRead = await run(`MATCH (av:ApplicationVersion {id: $id}) RETURN av`, { id: newId });
      return {
        avNode: requireGraphNode(outRead.records[0].get('value') ?? outRead.records[0].get('av')),
      };
    });

    return mapAppVersionRow(avNode);
  }
}
