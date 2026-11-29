import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { ReleaseApplicationDto } from '@stellode/models';
import {
  optionalString,
  requiredNestedArray,
  requiredString,
} from '../common/request-validation';
import { ReleaseComponentSelectionRequest } from './release-component-selection-request';

export class ReleaseApplicationRequest implements ReleaseApplicationDto {
  @ApiProperty({ type: String })
  @requiredString()
  applicationId!: string;

  @ApiPropertyOptional({ type: String, description: 'Обязателен, кроме первого релиза приложения; указывает на ApplicationVersion со статусом current' })
  @optionalString()
  sourceApplicationVersionId?: string;

  @ApiProperty({ type: [ReleaseComponentSelectionRequest] })
  @requiredNestedArray(ReleaseComponentSelectionRequest)
  components!: ReleaseComponentSelectionRequest[];

  @ApiPropertyOptional({ type: String, description: 'По умолчанию — следующий числовой номер' })
  @optionalString()
  version?: string;
}
