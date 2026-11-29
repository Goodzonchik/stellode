import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ApplicationVersionController } from './application-version.controller';
import { ApplicationVersionService } from './application-version.service';

describe('ApplicationVersionController', () => {
  const setup = async () => {
    const applicationVersionService = {
      getApplicationVersionsByApplicationElementId: jest.fn(),
      renameVersion: jest.fn(),
      getComposition: jest.fn(),
      getComponentsForRelease: jest.fn(),
      releasePreview: jest.fn(),
      release: jest.fn(),
      revert: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [ApplicationVersionController],
      providers: [
        {
          provide: ApplicationVersionService,
          useValue: applicationVersionService,
        },
      ],
    }).compile();

    return {
      controller: moduleRef.get(ApplicationVersionController),
      applicationVersionService,
    };
  };

  it('passes through HttpException from the service without remapping it to another status', async () => {
    const { controller, applicationVersionService } = await setup();
    const error = new ConflictException('duplicate version');
    applicationVersionService.renameVersion.mockRejectedValue(error);

    await expect(controller.renameVersion('av1', { version: '1.1' })).rejects.toBe(error);
  });

  it('passes through unexpected Error so the global filter can map it to 500', async () => {
    const { controller, applicationVersionService } = await setup();
    const error = new TypeError('unexpected failure');
    applicationVersionService.renameVersion.mockRejectedValue(error);

    await expect(controller.renameVersion('av1', { version: '1.1' })).rejects.toBe(error);
  });
});
