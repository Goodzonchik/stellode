/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { unitsApi } from '../../../api/units-api';
import { useCrossUnitUnitPick } from './useCrossUnitUnitPick';
import { useProviderCompositionPick } from './useProviderCompositionPick';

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

describe('useProviderCompositionPick', () => {
  it('builds application and public CV options from composition', () => {
    const composition = [
      {
        id: 'cv1',
        version: 1,
        status: 'active',
        isPublic: true,
        applicationId: 'app-1',
        applicationName: 'Web',
      },
    ];

    const { result } = renderHook(() =>
      useProviderCompositionPick({
        composition,
        featureVersionId: 'fv1',
        autoSelectSingle: true,
      }),
    );

    expect(result.current.providerApplicationOptions).toHaveLength(1);

    act(() => {
      result.current.setPickProviderApplicationId('app-1');
    });

    expect(result.current.publicCvOptions).toEqual([{ value: 'cv1', label: 'v1 (active)' }]);
  });
});
