import axios from 'axios';
import { parseDeletionBlocked } from './parse-deletion-blocked';

describe('parseDeletionBlocked', () => {
  it('parses blockingRelations from axios error', () => {
    const error = {
      isAxiosError: true,
      response: {
        data: {
          message: 'Cannot delete unit: blocking links found',
          blockingRelations: [
            {
              relationType: 'HAS_TEAM',
              direction: 'outgoing',
              targetId: 't1',
              targetKind: 'Team',
              targetName: 'A',
            },
          ],
        },
      },
    };
    jest.spyOn(axios, 'isAxiosError').mockReturnValue(true);
    expect(parseDeletionBlocked(error)).toEqual([
      {
        relationType: 'HAS_TEAM',
        direction: 'outgoing',
        targetId: 't1',
        targetKind: 'Team',
        targetName: 'A',
      },
    ]);
  });

  it('returns null when blockingRelations absent', () => {
    jest.spyOn(axios, 'isAxiosError').mockReturnValue(true);
    expect(
      parseDeletionBlocked({
        isAxiosError: true,
        response: { data: { message: 'fail' } },
      }),
    ).toBeNull();
  });
});
