import { Injectable } from '@nestjs/common';
import type {
  ApplicationVersionComposition,
  RenameApplicationVersionDto,
  ReleaseApplicationDto,
  ReleasePreviewDto,
  ReleasePreviewResponse,
  RevertApplicationDto,
} from '@stellode/models';
import { ApplicationVersionCompositionService } from './application-version-composition.service';
import { ApplicationVersionPreviewService } from './application-version-preview.service';
import { ApplicationVersionReleaseService } from './application-version-release.service';

@Injectable()
export class ApplicationVersionService {
  constructor(
    private readonly compositionService: ApplicationVersionCompositionService,
    private readonly releaseService: ApplicationVersionReleaseService,
    private readonly previewService: ApplicationVersionPreviewService,
  ) {}

  getApplicationVersionsByApplicationElementId(applicationElementId: string) {
    return this.compositionService.getApplicationVersionsByApplicationElementId(
      applicationElementId,
    );
  }

  renameVersion(id: string, dto: RenameApplicationVersionDto) {
    return this.compositionService.renameVersion(id, dto);
  }

  getComposition(applicationVersionId: string): Promise<ApplicationVersionComposition> {
    return this.compositionService.getComposition(applicationVersionId);
  }

  getComponentsForRelease(applicationVersionId: string) {
    return this.compositionService.getComponentsForRelease(applicationVersionId);
  }

  release(dto: ReleaseApplicationDto) {
    return this.releaseService.release(dto);
  }

  revert(dto: RevertApplicationDto) {
    return this.releaseService.revert(dto);
  }

  releasePreview(dto: ReleasePreviewDto): Promise<ReleasePreviewResponse> {
    return this.previewService.releasePreview(dto);
  }
}
