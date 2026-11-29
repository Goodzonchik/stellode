import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { RaiseFeatureComponentVersionDto } from '@stellode/models';
import {
  optionalString,
  requiredString,
} from '../common/request-validation';

export class RaiseFeatureComponentVersionRequest implements RaiseFeatureComponentVersionDto {
  @ApiProperty({ type: String, description: 'Черновик FeatureVersion' })
  @requiredString()
  featureVersionId!: string;

  @ApiProperty({ type: String, description: 'Текущая цель USES_COMPONENT_VERSION' })
  @requiredString()
  fromComponentVersionId!: string;

  @ApiProperty({ type: String, description: 'USES.applicationId кликнутой ноды' })
  @requiredString()
  applicationId!: string;

  @ApiPropertyOptional({
    type: String,
    description:
      'Целевая ComponentVersion; если нет — создаётся новая draft CV у того же Component',
  })
  @optionalString()
  toComponentVersionId?: string;
}
