import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { CreateApplicationDto } from '@stellode/models';
import {
  optionalString,
  requiredString,
} from '../common/request-validation';

export class CreateApplicationRequest implements CreateApplicationDto {
  @ApiProperty({ type: String })
  @requiredString()
  name!: string;

  @ApiProperty({ type: String, description: 'UUID юнита' })
  @requiredString()
  unitId!: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  description?: string;
}
