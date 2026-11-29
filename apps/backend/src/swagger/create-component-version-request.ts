import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { CreateComponentVersionDto } from '@stellode/models';
import {
  optionalString,
  requiredString,
} from '../common/request-validation';

export class CreateComponentVersionRequest implements CreateComponentVersionDto {
  @ApiProperty({ type: String })
  @requiredString()
  componentElementId!: string;

  @ApiPropertyOptional({ type: String, description: 'По умолчанию — следующий числовой номер' })
  @optionalString()
  version?: string;
}
