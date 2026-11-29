import { ApiPropertyOptional } from '@nestjs/swagger';
import type { UpdateServiceDto } from '@stellode/models';
import { optionalString } from '../common/request-validation';

export class UpdateServiceRequest implements UpdateServiceDto {
  @ApiPropertyOptional({ type: String })
  @optionalString()
  name?: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  description?: string;
}
