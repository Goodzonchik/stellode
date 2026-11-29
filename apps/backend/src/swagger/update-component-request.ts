import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { UpdateComponentDto } from '@stellode/models';
import {
  optionalString,
  requiredString,
} from '../common/request-validation';

export class UpdateComponentRequest implements UpdateComponentDto {
  @ApiProperty({ type: String })
  @requiredString()
  unitId!: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  name?: string;

  @ApiProperty({ type: String })
  @requiredString()
  teamId!: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  description?: string;
}
