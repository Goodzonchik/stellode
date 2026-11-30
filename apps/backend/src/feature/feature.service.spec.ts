import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Neo4jService } from '../neo4j/neo4j.service';
import { FeatureService } from './feature.service';

const featureProps = (overrides: Record<string, unknown> = {}) => ({
  id: 'f1',
  unitId: 'u1',
  name: 'SendEmail',
  description: null as string | null,
  type: 'feature',
  ...overrides,
});

const mkNode = (props: Record<string, unknown>) => ({
  properties: props,
  id: props.id as string,
  label: 'Feature' as const,
});

const mkFindAllRecord = (args: {
  readonly feature: Record<string, unknown>;
  readonly services: ReadonlyArray<{ id: string; name: string } | null>;
}) => ({
  get: (key: string) => {
    if (key === 'feature') return mkNode(args.feature);
    if (key === 'services') return [...args.services];
    return undefined;
  },
});

const uniquenessNoDuplicate = () => ({
  records: [{ get: (key: string) => (key === 'exists' ? false : undefined) }],
});

const mkFeatureCreateRecord = (props: Record<string, unknown>) => ({
  records: [{ get: (key: string) => (key === 'feature' ? mkNode(props) : undefined) }],
});

describe('FeatureService', () => {
  const setup = async (readImpl: jest.Mock, writeImpl?: jest.Mock) => {
    const neo4j = {
      read: readImpl,
      write: writeImpl ?? jest.fn().mockResolvedValue({ records: [] }),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [FeatureService, { provide: Neo4jService, useValue: neo4j }],
    }).compile();
    return { service: moduleRef.get(FeatureService), neo4j };
  };

  describe('create', () => {
    it('creates feature and AGGREGATES in a single write when serviceIds given', async () => {
      const read = jest.fn().mockResolvedValueOnce(uniquenessNoDuplicate());
      const write = jest
        .fn()
        .mockResolvedValue(mkFeatureCreateRecord(featureProps({ name: 'Alpha' })));
      const { service, neo4j } = await setup(read, write);

      const created = await service.create({
        unitId: 'u1',
        name: 'Alpha',
        serviceIds: ['s1', 's2'],
      });

      expect(created).toMatchObject({
        id: 'f1',
        unitId: 'u1',
        name: 'Alpha',
        services: [],
      });
      expect(neo4j.read).toHaveBeenCalledTimes(1);
      expect(neo4j.write).toHaveBeenCalledTimes(1);
      const query = neo4j.write.mock.calls[0][0] as string;
      const params = neo4j.write.mock.calls[0][1] as {
        edges: ReadonlyArray<{ serviceId: string; edgeId: string }>;
      };
      expect(query).toContain('UNWIND $edges');
      expect(query).toContain('AGGREGATES');
      expect(query).toContain('CALL');
      expect(params.edges).toHaveLength(2);
      expect(params.edges.map((edge) => edge.serviceId)).toEqual(['s1', 's2']);
      expect(params.edges.every((edge) => edge.edgeId.length > 0)).toBe(true);
    });

    it('creates feature with empty edges when serviceIds omitted', async () => {
      const read = jest.fn().mockResolvedValueOnce(uniquenessNoDuplicate());
      const write = jest
        .fn()
        .mockResolvedValue(mkFeatureCreateRecord(featureProps({ name: 'Beta' })));
      const { service, neo4j } = await setup(read, write);

      const created = await service.create({ unitId: 'u1', name: 'Beta' });

      expect(created).toMatchObject({ id: 'f1', name: 'Beta' });
      expect(neo4j.write).toHaveBeenCalledTimes(1);
      const params = neo4j.write.mock.calls[0][1] as { edges: unknown[] };
      expect(params.edges).toEqual([]);
    });
  });

  describe('findAll', () => {
    it('loads features with services in a single read', async () => {
      const read = jest.fn().mockResolvedValue({
        records: [
          mkFindAllRecord({
            feature: featureProps({ id: 'f1', name: 'Alpha' }),
            services: [
              { id: 's1', name: 'Mail' },
              null,
            ],
          }),
          mkFindAllRecord({
            feature: featureProps({ id: 'f2', name: 'Beta' }),
            services: [null],
          }),
        ],
      });
      const { service, neo4j } = await setup(read);

      const rows = await service.findAll({ unitId: 'u1' });

      expect(neo4j.read).toHaveBeenCalledTimes(1);
      expect(neo4j.read.mock.calls[0][1]).toEqual({ unitId: 'u1' });
      const query = neo4j.read.mock.calls[0][0] as string;
      expect(query).toContain('STAKEHOLDER');
      expect(query).toContain('OPTIONAL MATCH');
      expect(query).toContain('AGGREGATES');
      expect(query).toContain('collect(DISTINCT');
      expect(query).not.toContain('$featureId');
      expect(rows).toEqual([
        {
          id: 'f1',
          unitId: 'u1',
          name: 'Alpha',
          description: null,
          type: 'feature',
          services: [{ id: 's1', name: 'Mail' }],
        },
        {
          id: 'f2',
          unitId: 'u1',
          name: 'Beta',
          description: null,
          type: 'feature',
          services: [],
        },
      ]);
    });
  });

  describe('delete', () => {
    it('blocks when HAS_VERSION exists', async () => {
      const read = jest.fn().mockResolvedValue({
        records: [
          {
            get: (key: string) =>
              key === 'links'
                ? [
                    {
                      relationType: 'HAS_VERSION',
                      direction: 'outgoing',
                      targetId: 'fv1',
                      targetKind: 'FeatureVersion',
                      targetName: '1',
                      status: 'active',
                    },
                  ]
                : undefined,
          },
        ],
      });
      const { service } = await setup(read);
      await expect(service.delete('f1')).rejects.toThrow(BadRequestException);
    });

    it('deletes draft then feature when only HAS_DRAFT', async () => {
      const read = jest
        .fn()
        .mockResolvedValueOnce({
          records: [
            {
              get: (key: string) =>
                key === 'links'
                  ? [
                      {
                        relationType: 'HAS_DRAFT',
                        direction: 'outgoing',
                        targetId: 'fv-draft',
                        targetKind: 'FeatureVersion',
                        targetName: '1',
                        status: 'draft',
                      },
                    ]
                  : undefined,
            },
          ],
        })
        .mockResolvedValueOnce({
          records: [
            {
              get: (key: string) => {
                if (key === 'id') return 'fv-draft';
                if (key === 'incoming' || key === 'outgoing') return [null];
                return undefined;
              },
            },
          ],
        });
      const write = jest.fn().mockResolvedValue({ records: [] });
      const { service } = await setup(read, write);
      await expect(service.delete('f1')).resolves.toEqual({ id: 'f1' });
      expect(write.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
  });
});
