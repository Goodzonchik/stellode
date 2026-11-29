import { ApiProperty } from '@nestjs/swagger';
import type { GetFeatureVersionsDto } from '@stellode/models';
import { requiredString } from '../common/request-validation';

export class GetFeatureVersionsRequest implements GetFeatureVersionsDto {
  @ApiProperty({ type: String })
  @requiredString()
  featureElementId!: string;
}
