import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { CreateComponentDto } from '@stellode/models';
import {
  optionalBoolean,
  optionalString,
  requiredBoolean,
  requiredString,
} from '../common/request-validation';

export class CreateComponentRequest implements CreateComponentDto {
  @ApiProperty({ type: String })
  @requiredString()
  unitId!: string;

  @ApiProperty({ type: String })
  @requiredString()
  name!: string;

  @ApiProperty({ type: String })
  @requiredString()
  teamId!: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  description?: string;

  @ApiProperty({ type: Boolean })
  @requiredBoolean()
  isDependency!: boolean;

  @ApiPropertyOptional({ type: Boolean })
  @optionalBoolean()
  isPublic?: boolean;
}
