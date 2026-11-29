import { ApiProperty } from '@nestjs/swagger';
import type { RevertApplicationDto } from '@stellode/models';
import { requiredString } from '../common/request-validation';

export class RevertApplicationRequest implements RevertApplicationDto {
  @ApiProperty({ type: String })
  @requiredString()
  applicationId!: string;

  @ApiProperty({ type: String })
  @requiredString()
  sourceApplicationVersionId!: string;
}
