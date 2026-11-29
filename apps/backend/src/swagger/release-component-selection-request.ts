import { ApiProperty } from '@nestjs/swagger';
import { VersionStatus, type ReleaseComponentSelectionDto } from '@stellode/models';
import {
  requiredOneOf,
  requiredString,
} from '../common/request-validation';

export class ReleaseComponentSelectionRequest implements ReleaseComponentSelectionDto {
  @ApiProperty({ type: String })
  @requiredString()
  componentVersionId!: string;

  @ApiProperty({
    enum: [VersionStatus.Active, VersionStatus.Deprecated],
    description: 'Прикладной статус на ребре HAS_COMPONENT',
  })
  @requiredOneOf([VersionStatus.Active, VersionStatus.Deprecated])
  status!: 'active' | 'deprecated';
}
