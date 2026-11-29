import { ApiPropertyOptional } from '@nestjs/swagger';
import type { GetComponentsDto } from '@stellode/models';
import { optionalString } from '../common/request-validation';

export class GetComponentsRequest implements GetComponentsDto {
  @ApiPropertyOptional({ type: String, description: 'UUID юнита' })
  @optionalString()
  unitId?: string;
}
