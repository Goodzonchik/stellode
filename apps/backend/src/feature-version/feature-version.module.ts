import { Module } from '@nestjs/common';
import { ComponentVersionModule } from '../component-version/component-version.module';
import { FeatureVersionBindingsService } from './feature-version-bindings.service';
import { FeatureVersionController } from './feature-version.controller';
import { FeatureVersionDependsOnService } from './feature-version-depends-on.service';
import { FeatureVersionLifecycleService } from './feature-version-lifecycle.service';
import { FeatureVersionReadinessService } from './feature-version-readiness.service';
import { FeatureVersionService } from './feature-version.service';

@Module({
  imports: [ComponentVersionModule],
  controllers: [FeatureVersionController],
  providers: [
    FeatureVersionService,
    FeatureVersionLifecycleService,
    FeatureVersionBindingsService,
    FeatureVersionDependsOnService,
    FeatureVersionReadinessService,
  ],
  exports: [FeatureVersionService],
})
export class FeatureVersionModule {}
