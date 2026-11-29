import { ApiProperty } from '@nestjs/swagger';
import type { ComponentVersionsForUnitDto } from '@stellode/models';
import { requiredString } from '../common/request-validation';

export class ComponentVersionsForUnitRequest implements ComponentVersionsForUnitDto {
  @ApiProperty({ type: String })
  @requiredString()
  unitId!: string;
}
