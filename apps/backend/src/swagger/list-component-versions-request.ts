import { ApiProperty } from '@nestjs/swagger';
import type { ListComponentVersionsDto } from '@stellode/models';
import { requiredString } from '../common/request-validation';

export class ListComponentVersionsRequest implements ListComponentVersionsDto {
  @ApiProperty({ type: String })
  @requiredString()
  componentElementId!: string;
}
