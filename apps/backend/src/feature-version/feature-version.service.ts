import { Injectable } from '@nestjs/common';
import type {
  CheckFeatureVersionReadyResult,
  CreateFeatureVersionBodyDto,
  FeatureComponentVersionBinding,
  RaiseFeatureComponentVersionDto,
  RaiseFeatureComponentVersionResult,
} from '@stellode/models';
import type { VersionStatus as VersionStatusType } from '@stellode/models';
import type { Neo4jRun } from '../neo4j/neo4j.service';
import { FeatureVersionBindingsService } from './feature-version-bindings.service';
import { FeatureVersionLifecycleService } from './feature-version-lifecycle.service';

@Injectable()
export class FeatureVersionService {
  constructor(
    private readonly lifecycleService: FeatureVersionLifecycleService,
    private readonly bindingsService: FeatureVersionBindingsService,
  ) {}

  getFeatureVersionsByFeatureElementId(featureElementId: string) {
    return this.lifecycleService.getFeatureVersionsByFeatureElementId(featureElementId);
  }

  create(createFeatureVersionDto: CreateFeatureVersionBodyDto) {
    return this.lifecycleService.create(createFeatureVersionDto);
  }

  checkReadyToProduction(featureVersionId: string): Promise<CheckFeatureVersionReadyResult> {
    return this.lifecycleService.checkReadyToProduction(featureVersionId);
  }

  transition(dto: { featureVersionId: string; status: VersionStatusType }) {
    return this.lifecycleService.transition(dto);
  }

  raiseComponentVersion(
    dto: RaiseFeatureComponentVersionDto,
  ): Promise<RaiseFeatureComponentVersionResult> {
    return this.bindingsService.raiseComponentVersion(dto);
  }

  async patchUsesComponentVersions(
    featureVersionId: string,
    addBindingsRaw: FeatureComponentVersionBinding[],
    removeBindingsRaw: FeatureComponentVersionBinding[],
    run?: Neo4jRun,
  ) {
    await this.bindingsService.patchUsesComponentVersions(
      featureVersionId,
      addBindingsRaw,
      removeBindingsRaw,
      run,
    );
    return this.lifecycleService.findOne(featureVersionId);
  }

  remove(id: string) {
    return this.lifecycleService.remove(id);
  }
}
