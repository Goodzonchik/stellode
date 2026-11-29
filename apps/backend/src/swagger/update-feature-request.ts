import { ApiPropertyOptional } from '@nestjs/swagger';
import type { UpdateFeatureDto } from '@stellode/models';
import {
  optionalString,
  optionalStringArray,
} from '../common/request-validation';

export class UpdateFeatureRequest implements UpdateFeatureDto {
  @ApiPropertyOptional({ type: String })
  @optionalString()
  name?: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  description?: string;

  @ApiPropertyOptional({ type: [String] })
  @optionalStringArray()
  serviceIds?: string[];
}
