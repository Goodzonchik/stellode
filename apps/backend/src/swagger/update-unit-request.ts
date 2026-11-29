import { ApiPropertyOptional } from '@nestjs/swagger';
import type { UpdateUnitDto } from '@stellode/models';
import { optionalString } from '../common/request-validation';

export class UpdateUnitRequest implements UpdateUnitDto {
  @ApiPropertyOptional({ type: String })
  @optionalString()
  name?: string;

  @ApiPropertyOptional({ type: String })
  @optionalString()
  description?: string;
}
