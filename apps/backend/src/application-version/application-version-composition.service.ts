import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  ApplicationVersionStatus,
  isApplicationComponentStatus,
  parseVersionStatus,
  VersionStatus,
  type ApplicationVersionComposition,
  type ApplicationVersionCompositionItem,
  type RenameApplicationVersionDto,
} from '@stellode/models';
import {
  requireGraphNode,
  toComponentSummary,
  toComponentVersionSummary,
  toNewerVersionRow,
  isNewerVersionRow,
  isGraphNode,
  serializeCv,
} from '../common/graph-helpers';
import { assertVersionUniqueWithinParent } from '../common/parent-version-uniqueness';
import { Neo4jService } from '../neo4j/neo4j.service';
import { mapAppVersionRow } from './application-version.helpers';

@Injectable()
export class ApplicationVersionCompositionService {
  constructor(private readonly neo4jService: Neo4jService) {}

  async getApplicationVersionsByApplicationElementId(applicationElementId: string) {
    const query = `
      MATCH (a:Application {id: $applicationId})-[:HAS_VERSION]->(av:ApplicationVersion)
      RETURN av
      ORDER BY av.status ASC, coalesce(av.versionNumber, -1) DESC
    `;
    const result = await this.neo4jService.read(query, { applicationId: applicationElementId });
    return result.records
      .map((record) => record.get('value') ?? record.get('av'))
      .filter(isGraphNode)
      .map(mapAppVersionRow);
  }

  async renameVersion(id: string, dto: RenameApplicationVersionDto) {
    const trimmed = String(dto.version ?? '').trim();
    if (!trimmed) {
      throw new BadRequestException('Version must not be empty');
    }
    const findQuery = `
      MATCH (a:Application)-[:HAS_VERSION]->(av:ApplicationVersion {id: $id})
      RETURN a.id AS applicationId, av
    `;
    const findResult = await this.neo4jService.read(findQuery, { id });
    const findRecord = findResult.records[0];
    if (!findRecord) {
      throw new BadRequestException('ApplicationVersion not found');
    }
    const applicationId = String(findRecord.get('applicationId') ?? '');
    const av = findRecord.get('av');
    if (!isGraphNode(av) || !applicationId) {
      throw new BadRequestException('ApplicationVersion not found');
    }
    const props = av.properties as Record<string, unknown>;
    if (String(props.status ?? '') !== ApplicationVersionStatus.Current) {
      throw new BadRequestException('Only current ApplicationVersion can be renamed');
    }
    if (String(props.version ?? '') === trimmed) {
      return mapAppVersionRow(av);
    }
    await assertVersionUniqueWithinParent(
      this.neo4jService,
      'Application',
      applicationId,
      trimmed,
    );
    const writeQuery = `
      MATCH (av:ApplicationVersion {id: $id, status: 'current'})
      SET av.version = $version
      RETURN av
    `;
    const writeResult = await this.neo4jService.write(writeQuery, { id, version: trimmed });
    const updated = writeResult.records[0]?.get('av') ?? writeResult.records[0]?.get('value');
    if (!isGraphNode(updated)) {
      throw new BadRequestException('ApplicationVersion not found');
    }
    return mapAppVersionRow(updated);
  }

  async getComposition(applicationVersionId: string): Promise<ApplicationVersionComposition> {
    const metaQuery = `
      MATCH (a:Application)-[:HAS_VERSION]->(av:ApplicationVersion {id: $applicationVersionId})
      RETURN a.id AS applicationId, av
    `;
    const metaResult = await this.neo4jService.read(metaQuery, { applicationVersionId });
    const metaRecord = metaResult.records[0];
    if (!metaRecord) {
      throw new NotFoundException('ApplicationVersion not found');
    }
    const applicationId = String(metaRecord.get('applicationId') ?? '');
    const av = metaRecord.get('av');
    if (!isGraphNode(av) || !applicationId) {
      throw new NotFoundException('ApplicationVersion not found');
    }
    const avProps = av.properties as Record<string, unknown>;
    const avStatusRaw = String(avProps.status ?? '');
    const status =
      avStatusRaw === ApplicationVersionStatus.Previous
        ? ApplicationVersionStatus.Previous
        : ApplicationVersionStatus.Current;
    const itemsQuery = `
      MATCH (av:ApplicationVersion {id: $applicationVersionId})-[hc:HAS_COMPONENT]->(cv:ComponentVersion)
      OPTIONAL MATCH (linked:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
      OPTIONAL MATCH (byProp:Component {id: cv.componentId})
      WITH hc, cv, coalesce(head(collect(DISTINCT linked)), head(collect(DISTINCT byProp))) AS c
      WHERE c IS NOT NULL
      OPTIONAL MATCH (team:Team)-[:MAINTAINS]->(c)
      WITH hc, cv, c, head(collect(team)) AS team
      RETURN cv.id AS componentVersionId, c.id AS componentId, c.name AS componentName,
        team.id AS teamId, team.name AS teamName, cv.version AS componentVersion,
        hc.status AS status, cv.status AS componentVersionStatus
      ORDER BY c.name ASC
    `;
    const itemsResult = await this.neo4jService.read(itemsQuery, { applicationVersionId });
    const items: ApplicationVersionCompositionItem[] = itemsResult.records.map((record) => {
      const statusRaw = String(record.get('status') ?? '');
      const itemStatus = isApplicationComponentStatus(statusRaw)
        ? statusRaw
        : VersionStatus.Active;
      const globalStatus =
        parseVersionStatus(record.get('componentVersionStatus')) ?? VersionStatus.Active;
      const teamIdRaw = record.get('teamId');
      const teamNameRaw = record.get('teamName');
      return {
        componentVersionId: String(record.get('componentVersionId') ?? ''),
        componentId: String(record.get('componentId') ?? ''),
        componentName: String(record.get('componentName') ?? ''),
        teamId: teamIdRaw === null || teamIdRaw === undefined ? null : String(teamIdRaw),
        teamName: teamNameRaw === null || teamNameRaw === undefined ? null : String(teamNameRaw),
        componentVersion: String(record.get('componentVersion') ?? ''),
        status: itemStatus,
        componentVersionStatus: globalStatus,
      };
    });
    return {
      applicationVersionId: String(avProps.id ?? applicationVersionId),
      applicationId,
      version: String(avProps.version ?? ''),
      status,
      items,
    };
  }

  async getComponentsForRelease(applicationVersionId: string) {
    const query = `
      MATCH (av:ApplicationVersion {id: $applicationVersionId})-[hc:HAS_COMPONENT]->(cv:ComponentVersion)
      WITH hc, cv, av.unitId AS tid, av.applicationId AS thisAppId
      OPTIONAL MATCH (linked:Component)-[:HAS_VERSION|HAS_DRAFT]->(cv)
      OPTIONAL MATCH (byProp:Component {id: cv.componentId})
      WITH tid, thisAppId, cv, hc,
        coalesce(head(collect(DISTINCT linked)), head(collect(DISTINCT byProp))) AS c
      WHERE c IS NOT NULL
      RETURN cv, c, hc.status AS applicationStatus,
        head(COLLECT {
          MATCH (team:Team)-[:MAINTAINS]->(c)
          RETURN {id: team.id, name: team.name}
        }) AS team,
        COLLECT {
          MATCH (newer:ComponentVersion {componentId: c.id, unitId: tid})
          WHERE newer.versionNumber > cv.versionNumber
          RETURN {id: newer.id, version: newer.version, versionNumber: newer.versionNumber, status: newer.status}
        } AS newerVersions,
        COLLECT {
          MATCH (otherAv:ApplicationVersion {status: 'current'})-[otherHc:HAS_COMPONENT]->(cv)
          WHERE otherAv.applicationId <> thisAppId
          OPTIONAL MATCH (app:Application {id: otherAv.applicationId})
          RETURN {
            applicationId: otherAv.applicationId,
            applicationName: app.name,
            status: otherHc.status
          }
        } AS otherApplications
    `;

    const result = await this.neo4jService.read(query, { applicationVersionId });
    return result.records.map((r) => {
      const cv = serializeCv(requireGraphNode(r.get('cv')));
      const c = mapAppVersionRow(requireGraphNode(r.get('c')));
      const team = r.get('team') as { id: string; name: string } | null;
      const newerRaw = r.get('newerVersions') as unknown[];
      const newerVersions = newerRaw
        .filter((x): x is Record<string, unknown> => isNewerVersionRow(x))
        .map(toNewerVersionRow)
        .sort((a, b) => b.versionNumber - a.versionNumber);
      const applicationStatusRaw = String(r.get('applicationStatus') ?? '');
      const applicationStatus = isApplicationComponentStatus(applicationStatusRaw)
        ? applicationStatusRaw
        : VersionStatus.Active;
      const otherRaw = r.get('otherApplications');
      const otherApplications = Array.isArray(otherRaw)
        ? otherRaw
            .filter(
              (row): row is Record<string, unknown> =>
                typeof row === 'object' && row !== null,
            )
            .map((row) => ({
              applicationId: String(row.applicationId ?? ''),
              applicationName: String(row.applicationName ?? ''),
              status: isApplicationComponentStatus(String(row.status ?? ''))
                ? String(row.status)
                : VersionStatus.Active,
            }))
            .filter((row) => row.applicationId.length > 0)
        : [];
      const cRec = c as Record<string, unknown>;
      const cvRec = cv as Record<string, unknown>;
      return {
        component: toComponentSummary(cRec),
        team: team ?? null,
        componentVersion: toComponentVersionSummary(cvRec),
        applicationStatus,
        otherApplications,
        hasNewerVersion: newerVersions.length > 0,
        newerVersions,
      };
    });
  }
}
