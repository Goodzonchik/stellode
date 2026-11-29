import { Module } from '@nestjs/common';
import { ApplicationVersionCompositionService } from './application-version-composition.service';
import { ApplicationVersionController } from './application-version.controller';
import { ApplicationVersionPreviewService } from './application-version-preview.service';
import { ApplicationVersionReleaseService } from './application-version-release.service';
import { ApplicationVersionService } from './application-version.service';

@Module({
  controllers: [ApplicationVersionController],
  providers: [
    ApplicationVersionCompositionService,
    ApplicationVersionReleaseService,
    ApplicationVersionPreviewService,
    ApplicationVersionService,
  ],
  exports: [ApplicationVersionService],
})
export class ApplicationVersionModule {}
