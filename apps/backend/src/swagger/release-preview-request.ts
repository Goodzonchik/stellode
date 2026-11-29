import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ReleasePreviewMode, type ReleasePreviewDto } from '@stellode/models';
import {
  optionalNestedArray,
  optionalString,
  requiredOneOf,
  requiredString,
} from '../common/request-validation';
import { ReleaseComponentSelectionRequest } from './release-component-selection-request';

export class ReleasePreviewRequest implements ReleasePreviewDto {
  @ApiProperty({ type: String })
  @requiredString()
  applicationId!: string;

  @ApiProperty({ enum: Object.values(ReleasePreviewMode) })
  @requiredOneOf(Object.values(ReleasePreviewMode))
  mode!: 'release' | 'revert';

  @ApiPropertyOptional({ type: String })
  @optionalString()
  sourceApplicationVersionId?: string;

  @ApiPropertyOptional({ type: [ReleaseComponentSelectionRequest], description: 'Для mode=release: новый состав' })
  @optionalNestedArray(ReleaseComponentSelectionRequest)
  components?: ReleaseComponentSelectionRequest[];
}
