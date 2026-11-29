import { ApiPropertyOptional } from '@nestjs/swagger';
import type { UpdateApplicationDto } from '@stellode/models';
import { optionalString } from '../common/request-validation';

export class UpdateApplicationRequest implements UpdateApplicationDto {
  @ApiPropertyOptional({ type: String })
  @optionalString()
  name?: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  description?: string;
}
