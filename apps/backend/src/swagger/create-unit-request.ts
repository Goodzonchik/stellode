import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { CreateUnitDto } from '@stellode/models';
import { optionalString, requiredString } from '../common/request-validation';

export class CreateUnitRequest implements CreateUnitDto {
  @ApiProperty({ type: String })
  @requiredString()
  name!: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  description?: string;
}
