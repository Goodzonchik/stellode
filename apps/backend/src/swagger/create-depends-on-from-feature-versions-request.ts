import { ApiProperty } from '@nestjs/swagger';
import type { CreateDependsOnFromFeatureVersionsDto } from '@stellode/models';
import { requiredString } from '../common/request-validation';

export class CreateDependsOnFromFeatureVersionsRequest implements CreateDependsOnFromFeatureVersionsDto {
  @ApiProperty({ type: String })
  @requiredString()
  sourceComponentVersionId!: string;

  @ApiProperty({ type: String })
  @requiredString()
  targetComponentVersionId!: string;

  @ApiProperty({ type: String })
  @requiredString()
  consumerFeatureVersionId!: string;

  @ApiProperty({ type: String })
  @requiredString()
  providerFeatureVersionId!: string;

  @ApiProperty({ type: String })
  @requiredString()
  consumerApplicationId!: string;

  @ApiProperty({ type: String })
  @requiredString()
  providerApplicationId!: string;
}
