import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { CreateEdgeDto } from '@stellode/models';
import {
  optionalNested,
  requiredString,
} from '../common/request-validation';
import { DependsOnContextRequest } from './depends-on-context-request';

export class CreateEdgeRequest implements CreateEdgeDto {
  @ApiProperty({ type: String })
  @requiredString()
  source!: string;

  @ApiProperty({ type: String })
  @requiredString()
  target!: string;

  @ApiPropertyOptional({ type: DependsOnContextRequest })
  @optionalNested(DependsOnContextRequest)
  context?: DependsOnContextRequest;
}
