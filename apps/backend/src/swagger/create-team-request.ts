import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { CreateTeamDto } from '@stellode/models';
import {
  optionalString,
  requiredString,
} from '../common/request-validation';

export class CreateTeamRequest implements CreateTeamDto {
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
