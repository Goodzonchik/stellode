import { ApiProperty } from '@nestjs/swagger';
import type { ListApplicationVersionsDto } from '@stellode/models';
import { requiredString } from '../common/request-validation';

export class ListApplicationVersionsRequest implements ListApplicationVersionsDto {
  @ApiProperty({ type: String })
  @requiredString()
  applicationElementId!: string;
}
