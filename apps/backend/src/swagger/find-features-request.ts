import { ApiPropertyOptional } from '@nestjs/swagger';
import type { FindFeaturesDto } from '@stellode/models';
import { optionalString } from '../common/request-validation';

export class FindFeaturesRequest implements FindFeaturesDto {
  @ApiPropertyOptional({ type: String, description: 'UUID юнита' })
  @optionalString()
  unitId?: string;
}
