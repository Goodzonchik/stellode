import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { CreateFeatureDto } from '@stellode/models';
import {
  optionalString,
  optionalStringArray,
  requiredString,
} from '../common/request-validation';

export class CreateFeatureRequest implements CreateFeatureDto {
  @ApiProperty({ type: String })
  @requiredString()
  name!: string;

  @ApiProperty({ type: String, description: 'UUID юнита' })
  @requiredString()
  unitId!: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  description?: string;

  @ApiPropertyOptional({ type: [String], description: 'UUID сервисов' })
  @optionalStringArray()
  serviceIds?: string[];
}
