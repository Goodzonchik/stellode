import { ApiProperty } from '@nestjs/swagger';
import type { ReleaseComponentsDto } from '@stellode/models';
import { requiredString } from '../common/request-validation';

export class ReleaseComponentsRequest implements ReleaseComponentsDto {
  @ApiProperty({ type: String })
  @requiredString()
  applicationVersionId!: string;
}
