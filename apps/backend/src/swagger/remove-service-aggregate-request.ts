import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { RemoveServiceAggregateDto } from '@stellode/models';
import {
  optionalString,
  requiredString,
} from '../common/request-validation';

export class RemoveServiceAggregateRequest implements RemoveServiceAggregateDto {
  @ApiProperty({ type: String, description: 'UUID фичи' })
  @requiredString()
  featureId!: string;

  @ApiPropertyOptional({ type: String, description: 'Причина снятия (сохраняется как deleted_reason)' })
  @optionalString()
  deletedReason?: string;
}
