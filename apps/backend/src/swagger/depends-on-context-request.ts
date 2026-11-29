import { ApiPropertyOptional } from '@nestjs/swagger';
import type { DependsOnContextDto } from '@stellode/models';
import { optionalString } from '../common/request-validation';

export class DependsOnContextRequest implements DependsOnContextDto {
  @ApiPropertyOptional({ type: String })
  @optionalString()
  consumerServiceId?: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  providerServiceId?: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  consumerApplicationId?: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  providerApplicationId?: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  consumerFeatureId?: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  consumerFeatureVersionId?: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  providerFeatureId?: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  providerFeatureVersionId?: string;
}
