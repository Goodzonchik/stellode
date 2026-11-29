import { ApiProperty } from '@nestjs/swagger';
import type { AddServiceAggregateDto } from '@stellode/models';
import { requiredString } from '../common/request-validation';

export class AddServiceAggregateRequest implements AddServiceAggregateDto {
  @ApiProperty({ type: String, description: 'UUID фичи' })
  @requiredString()
  featureId!: string;
}
