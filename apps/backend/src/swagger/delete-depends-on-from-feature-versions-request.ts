import { ApiProperty } from '@nestjs/swagger';
import type { DeleteDependsOnFromFeatureVersionsDto } from '@stellode/models';
import { requiredString } from '../common/request-validation';

export class DeleteDependsOnFromFeatureVersionsRequest
  implements DeleteDependsOnFromFeatureVersionsDto
{
  @ApiProperty({ type: String, description: 'Конец ребра — consumer ComponentVersion' })
  @requiredString()
  sourceComponentVersionId!: string;

  @ApiProperty({ type: String, description: 'Конец ребра — provider ComponentVersion' })
  @requiredString()
  targetComponentVersionId!: string;

  @ApiProperty({ type: String, description: 'Draft FeatureVersion — владелец копии DEPENDS_ON' })
  @requiredString()
  consumerFeatureVersionId!: string;

  @ApiProperty({ type: String, description: 'Из context ребра' })
  @requiredString()
  consumerApplicationId!: string;

  @ApiProperty({ type: String, description: 'Из context ребра' })
  @requiredString()
  providerApplicationId!: string;
}
