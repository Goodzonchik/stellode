/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { featureVersionsApi } from '../../../api/feature-versions-api';
import { useServiceFeatureVersionCascade } from './useServiceFeatureVersionCascade';

jest.mock('../../../api/feature-versions-api', () => ({
  featureVersionsApi: { list: jest.fn() },
}));

const list = featureVersionsApi.list as jest.MockedFunction<typeof featureVersionsApi.list>;

const services = [{ id: 's1', name: 'Service' }];
const features = [
  { id: 'f1', name: 'Feature', services: [{ id: 's1' }] },
  { id: 'f2', name: 'Other', services: [{ id: 's2' }] },
];

describe('useServiceFeatureVersionCascade', () => {
  beforeEach(() => {
    list.mockReset();
    list.mockResolvedValue([{ id: 'fv1', version: 2, status: 'draft' }] as never);
  });

  it('resets lower steps when service changes', async () => {
    const { result } = renderHook(() =>
      useServiceFeatureVersionCascade({
        enabled: true,
        services,
        features,
        autoSelectSingle: false,
      }),
    );

    act(() => {
      result.current.setServiceId('s1');
    });
    act(() => {
      result.current.setFeatureId('f1');
    });

    await waitFor(() => expect(result.current.fvOptions).toHaveLength(1));

    act(() => {
      result.current.setFeatureVersionId('fv1');
    });
    expect(result.current.featureVersionId).toBe('fv1');

    act(() => {
      result.current.setServiceId('s1');
    });

    expect(result.current.featureId).toBeNull();
    expect(result.current.featureVersionId).toBeNull();
  });

  it('auto-selects sole options when enabled', async () => {
    const { result } = renderHook(() =>
      useServiceFeatureVersionCascade({
        enabled: true,
        services,
        features: [{ id: 'f1', name: 'Feature', services: [{ id: 's1' }] }],
        autoSelectSingle: true,
      }),
    );

    await waitFor(() => expect(result.current.serviceId).toBe('s1'));
    await waitFor(() => expect(result.current.featureId).toBe('f1'));
    await waitFor(() => expect(result.current.featureVersionId).toBe('fv1'));
  });

  it('filters feature options by selected service', () => {
    const { result } = renderHook(() =>
      useServiceFeatureVersionCascade({
        enabled: true,
        services,
        features,
        autoSelectSingle: false,
      }),
    );

    act(() => {
      result.current.setServiceId('s1');
    });

    expect(result.current.featureOptions).toEqual([{ value: 'f1', label: 'Feature' }]);
  });
});
