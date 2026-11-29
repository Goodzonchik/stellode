import { BadRequestException } from '@nestjs/common';
import { createValidationPipe } from './create-validation-pipe';
import { CreateUnitRequest } from '../swagger/create-unit-request';
import { ReleaseApplicationRequest } from '../swagger/release-application-request';

const transformBody = async <T extends object>(
  value: object,
  metatype: new () => T,
): Promise<T> =>
  createValidationPipe().transform(value, {
    type: 'body',
    metatype,
  });

describe('createValidationPipe', () => {
  it('rejects empty unit create payload with 400', async () => {
    await expect(transformBody({}, CreateUnitRequest)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects unknown fields in unit payload', async () => {
    await expect(
      transformBody(
        {
          name: 'Unit',
          extra: 'unexpected',
        },
        CreateUnitRequest,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('validates nested release components payloads', async () => {
    await expect(
      transformBody(
        {
          applicationId: 'app-1',
          components: [{ componentVersionId: 'cv-1' }],
        },
        ReleaseApplicationRequest,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
