import { ApiProperty } from '@nestjs/swagger';
import type { RenameApplicationVersionDto } from '@stellode/models';
import { requiredString } from '../common/request-validation';

export class RenameApplicationVersionRequest implements RenameApplicationVersionDto {
  @ApiProperty({ type: String, description: 'Новая строка version (после trim, уникальна в пределах Application)' })
  @requiredString()
  version!: string;
}
