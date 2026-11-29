import { ApiPropertyOptional } from '@nestjs/swagger';
import type { FindApplicationsDto } from '@stellode/models';
import { optionalString } from '../common/request-validation';

export class FindApplicationsRequest implements FindApplicationsDto {
  @ApiPropertyOptional({ type: String, description: 'UUID юнита' })
  @optionalString()
  unitId?: string;
}
