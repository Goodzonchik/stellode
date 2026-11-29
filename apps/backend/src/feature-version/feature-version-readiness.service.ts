import { BadRequestException, Injectable } from '@nestjs/common';
import { VersionStatus, type FeatureBindingReadiness } from '@stellode/models';
import { Neo4jService } from '../neo4j/neo4j.service';
import {
  bindingCrossUnitBatchQuery,
  bindingUsesBatchQuery,
} from './feature-version.cypher';
import { toReadinessBindings } from './feature-version.mappers';
import { draftReadyForProduction } from './draft-ready-for-production';

export type FeatureVersionBindingLoad = {
  readonly id: string;
  readonly status: string;
  readonly bindings: readonly FeatureBindingReadiness[];
  readonly crossUnitBindings: readonly FeatureBindingReadiness[];
  readonly readyToProduction: boolean;
};

@Injectable()
export class FeatureVersionReadinessService {
  constructor(private readonly neo4jService: Neo4jService) {}

  async loadBindingReadinessBatch(
    featureVersionIds: readonly string[],
  ): Promise<Map<string, FeatureVersionBindingLoad>> {
    const ids = [...new Set(featureVersionIds)];
    if (ids.length === 0) return new Map();

    const usesResult = await this.neo4jService.read(bindingUsesBatchQuery, { ids });
    const crossUnitResult = await this.neo4jService.read(bindingCrossUnitBatchQuery, { ids });
    const crossUnitById = new Map<string, FeatureBindingReadiness[]>();
    for (const record of crossUnitResult.records) {
      const id = String(record.get('id') ?? '');
      if (id.length === 0) continue;
      crossUnitById.set(id, toReadinessBindings(record.get('crossUnitBindingRows')));
    }

    const loaded = new Map<string, FeatureVersionBindingLoad>();
    for (const record of usesResult.records) {
      const id = String(record.get('id') ?? '');
      if (id.length === 0) continue;
      const bindings = toReadinessBindings(record.get('bindingRows'));
      const crossUnitBindings = crossUnitById.get(id) ?? [];
      loaded.set(id, {
        id,
        status: String(record.get('status') ?? ''),
        bindings,
        crossUnitBindings,
        readyToProduction: draftReadyForProduction(bindings, crossUnitBindings),
      });
    }
    return loaded;
  }

  async loadBindingReadiness(featureVersionId: string): Promise<FeatureVersionBindingLoad> {
    const loaded = await this.loadBindingReadinessBatch([featureVersionId]);
    const row = loaded.get(featureVersionId);
    if (!row) {
      throw new BadRequestException('FeatureVersion not found');
    }
    return row;
  }

  async getReadyToProductionMap(featureVersionIds: readonly string[]) {
    const loaded = await this.loadBindingReadinessBatch(featureVersionIds);
    return new Map(
      [...loaded.values()].map((row) => {
        const ready = row.status !== VersionStatus.Draft ? false : row.readyToProduction;
        return [row.id, ready] as const;
      }),
    );
  }
}
