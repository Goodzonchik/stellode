import { BadRequestException } from '@nestjs/common';
import { BlockingRelationDirection } from './version-delete';
import {
  assertApplicationDeletable,
  assertNoAggregatesOnService,
  assertNoOutgoingRelations,
} from './parent-delete';

const mkOutgoingRecord = (rows: unknown) => ({
  get: (key: string) => (key === 'outgoing' || key === 'refs' ? rows : undefined),
});

describe('assertNoOutgoingRelations', () => {
  it('does nothing when node missing', async () => {
    const neo4jService = { read: jest.fn().mockResolvedValue({ records: [] }) };
    await expect(
      assertNoOutgoingRelations({
        neo4jService: neo4jService as never,
        label: 'Unit',
        id: 'u1',
        entity: 'unit',
      }),
    ).resolves.toBeUndefined();
  });

  it('throws when outgoing relations exist', async () => {
    const row = {
      relationType: 'HAS_TEAM',
      direction: BlockingRelationDirection.Outgoing,
      targetId: 't1',
      targetKind: 'Team',
      targetName: 'Platform',
    };
    const neo4jService = {
      read: jest.fn().mockResolvedValue({ records: [mkOutgoingRecord([row])] }),
    };
    await expect(
      assertNoOutgoingRelations({
        neo4jService: neo4jService as never,
        label: 'Unit',
        id: 'u1',
        entity: 'unit',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('assertNoAggregatesOnService', () => {
  it('allows delete when no aggregates', async () => {
    const neo4jService = {
      read: jest.fn().mockResolvedValue({ records: [mkOutgoingRecord([null])] }),
    };
    await expect(
      assertNoAggregatesOnService({ neo4jService: neo4jService as never, id: 's1' }),
    ).resolves.toBeUndefined();
  });
});

describe('assertApplicationDeletable', () => {
  it('blocks on USES.applicationId refs', async () => {
    const neo4jService = {
      read: jest
        .fn()
        .mockResolvedValueOnce({ records: [mkOutgoingRecord([null])] })
        .mockResolvedValueOnce({
          records: [
            mkOutgoingRecord([
              {
                relationType: 'USES_COMPONENT_VERSION',
                direction: BlockingRelationDirection.Outgoing,
                targetId: 'fv1',
                targetKind: 'FeatureVersion',
                targetName: '1',
              },
            ]),
          ],
        })
        .mockResolvedValueOnce({ records: [mkOutgoingRecord([])] }),
    };
    await expect(
      assertApplicationDeletable({ neo4jService: neo4jService as never, id: 'app1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
