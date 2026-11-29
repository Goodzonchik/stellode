import { ApiProperty } from '@nestjs/swagger';
import { VersionStatus, type TransitionFeatureVersionBodyDto } from '@stellode/models';
import {
  requiredOneOf,
  requiredString,
} from '../common/request-validation';

export class TransitionFeatureVersionRequest implements TransitionFeatureVersionBodyDto {
  @ApiProperty({ type: String })
  @requiredString()
  featureVersionId!: string;

  @ApiProperty({ enum: Object.values(VersionStatus) })
  @requiredOneOf(Object.values(VersionStatus))
  status!: string;
}
