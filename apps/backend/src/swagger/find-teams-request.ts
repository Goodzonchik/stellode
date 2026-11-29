import { ApiPropertyOptional } from '@nestjs/swagger';
import type { FindTeamsDto } from '@stellode/models';
import { optionalString } from '../common/request-validation';

export class FindTeamsRequest implements FindTeamsDto {
  @ApiPropertyOptional({ type: String, description: 'UUID юнита' })
  @optionalString()
  unitId?: string;
}
