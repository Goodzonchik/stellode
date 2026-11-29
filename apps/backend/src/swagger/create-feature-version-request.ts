import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { CreateFeatureVersionBodyDto } from '@stellode/models';
import {
  optionalString,
  requiredString,
} from '../common/request-validation';

export class CreateFeatureVersionRequest implements CreateFeatureVersionBodyDto {
  @ApiProperty({ type: String })
  @requiredString()
  featureElementId!: string;

  @ApiPropertyOptional({ type: String, description: 'По умолчанию — следующий числовой номер' })
  @optionalString()
  version?: string;
}
