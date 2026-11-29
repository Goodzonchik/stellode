import { ApiPropertyOptional } from '@nestjs/swagger';
import type { UpdateTeamDto } from '@stellode/models';
import { optionalString } from '../common/request-validation';

export class UpdateTeamRequest implements UpdateTeamDto {
  @ApiPropertyOptional({ type: String })
  @optionalString()
  name?: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  description?: string;
}
