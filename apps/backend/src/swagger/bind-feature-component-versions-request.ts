import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { BindFeatureComponentVersionsDto } from '@stellode/models';
import {
  optionalNestedArray,
  requiredString,
} from '../common/request-validation';
import { FeatureComponentVersionBindingRequest } from './feature-component-version-binding-request';

export class BindFeatureComponentVersionsRequest implements BindFeatureComponentVersionsDto {
  @ApiProperty({ type: String })
  @requiredString()
  featureVersionId!: string;

  @ApiPropertyOptional({ type: [FeatureComponentVersionBindingRequest] })
  @optionalNestedArray(FeatureComponentVersionBindingRequest)
  add?: FeatureComponentVersionBindingRequest[];

  @ApiPropertyOptional({ type: [FeatureComponentVersionBindingRequest] })
  @optionalNestedArray(FeatureComponentVersionBindingRequest)
  remove?: FeatureComponentVersionBindingRequest[];
}
