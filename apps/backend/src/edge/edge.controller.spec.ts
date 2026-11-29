import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EdgeController } from './edge.controller';
import { EdgeService } from './edge.service';

describe('EdgeController', () => {
  const setup = async () => {
    const edgeService = {
      createDependsOnFromFeatureVersions: jest.fn(),
      deleteDependsOnFromFeatureVersions: jest.fn(),
      create: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [EdgeController],
      providers: [{ provide: EdgeService, useValue: edgeService }],
    }).compile();

    return {
      controller: moduleRef.get(EdgeController),
      edgeService,
    };
  };

  it('passes through HttpException from the service without wrapping it into a generic 400', async () => {
    const { controller, edgeService } = await setup();
    const error = new BadRequestException('known business rule');
    edgeService.create.mockRejectedValue(error);

    await expect(controller.create({ source: 's', target: 't' })).rejects.toBe(error);
  });

  it('passes through unexpected Error so the global filter can map it to 500', async () => {
    const { controller, edgeService } = await setup();
    const error = new TypeError('cypher mapping failed');
    edgeService.create.mockRejectedValue(error);

    await expect(controller.create({ source: 's', target: 't' })).rejects.toBe(error);
  });
});
