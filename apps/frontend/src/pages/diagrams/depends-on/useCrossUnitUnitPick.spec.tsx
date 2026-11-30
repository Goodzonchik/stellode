/**
 * @jest-environment jsdom
 */
import { renderHook, waitFor } from '@testing-library/react';
import { unitsApi } from '../../../api/units-api';
import { useCrossUnitUnitPick } from './useCrossUnitUnitPick';

jest.mock('../../../api/units-api', () => ({
  unitsApi: { list: jest.fn() },
}));

const list = unitsApi.list as jest.MockedFunction<typeof unitsApi.list>;

describe('useCrossUnitUnitPick', () => {
  beforeEach(() => {
    list.mockReset();
    list.mockResolvedValue([
      { id: 'home', name: 'Home' },
      { id: 'other', name: 'Other' },
    ] as never);
  });

  it('excludes home units from options', async () => {
    const { result } = renderHook(() =>
      useCrossUnitUnitPick({
        enabled: true,
        excludeUnitIds: ['home'],
        autoSelectSingle: true,
      }),
    );

    await waitFor(() => expect(result.current.unitOptions).toHaveLength(1));
    expect(result.current.unitOptions[0]?.value).toBe('other');
    await waitFor(() => expect(result.current.pickUnitId).toBe('other'));
  });
});
