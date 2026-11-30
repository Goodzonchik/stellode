/**
 * @jest-environment jsdom
 */
import { act, renderHook } from '@testing-library/react';
import { useProviderCompositionPick } from './useProviderCompositionPick';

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
