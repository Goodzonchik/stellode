import { ApiProperty } from '@nestjs/swagger';
import type { CheckFeatureVersionReadyDto } from '@stellode/models';
import { requiredString } from '../common/request-validation';

export class CheckFeatureVersionReadyRequest implements CheckFeatureVersionReadyDto {
  @ApiProperty({ type: String })
  @requiredString()
  featureVersionId!: string;
}
