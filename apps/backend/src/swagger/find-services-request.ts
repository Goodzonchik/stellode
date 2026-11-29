import { ApiPropertyOptional } from '@nestjs/swagger';
import type { FindServicesDto } from '@stellode/models';
import { optionalString } from '../common/request-validation';

export class FindServicesRequest implements FindServicesDto {
  @ApiPropertyOptional({ type: String, description: 'UUID юнита' })
  @optionalString()
  unitId?: string;
}
