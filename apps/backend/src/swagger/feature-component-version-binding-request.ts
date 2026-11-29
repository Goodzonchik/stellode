import { ApiProperty } from '@nestjs/swagger';
import type { FeatureComponentVersionBinding } from '@stellode/models';
import { requiredString } from '../common/request-validation';

export class FeatureComponentVersionBindingRequest implements FeatureComponentVersionBinding {
  @ApiProperty({ type: String })
  @requiredString()
  componentVersionId!: string;

  @ApiProperty({ type: String })
  @requiredString()
  applicationId!: string;
}
