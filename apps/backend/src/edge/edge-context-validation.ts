import { BadRequestException } from '@nestjs/common';
import type { DependsOnContextDto } from '@stellode/models';

export const contextHasBusinessKeys = (context: DependsOnContextDto | undefined): boolean => {
  if (context === undefined) return false;
  return Object.values(context).some(
    (value) => typeof value === 'string' && value.trim().length > 0,
  );
};

const isFilled = (value: string | undefined): boolean => value !== undefined && value.trim() !== '';

export const assertContextSideComplete = (
  values: ReadonlyArray<string | undefined>,
  side: 'consumer' | 'provider',
): void => {
  const serviceId = values[0];
  const applicationId = values[1];
  const featureId = values[2];
  const featureVersionId = values[3];
  const allFilled = [serviceId, applicationId, featureId, featureVersionId].every(isFilled);
  if (!allFilled) {
    throw new BadRequestException(
      `Контекст ${side} должен включать идентификаторы service, application, feature и featureVersion`,
    );
  }
};
