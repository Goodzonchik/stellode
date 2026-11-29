/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { applicationsApi } from '../../../api/applications-api';
import { featuresApi } from '../../../api/features-api';
import { servicesApi } from '../../../api/services-api';
import { useUnitCatalog } from './useUnitCatalog';

jest.mock('../../../api/services-api', () => ({
  servicesApi: { list: jest.fn() },
}));

jest.mock('../../../api/applications-api', () => ({
  applicationsApi: { list: jest.fn() },
}));

jest.mock('../../../api/features-api', () => ({
  featuresApi: { list: jest.fn() },
}));

const servicesList = servicesApi.list as jest.MockedFunction<typeof servicesApi.list>;
const applicationsList = applicationsApi.list as jest.MockedFunction<
  typeof applicationsApi.list
>;
const featuresList = featuresApi.list as jest.MockedFunction<typeof featuresApi.list>;

describe('useUnitCatalog', () => {
  beforeEach(() => {
    servicesList.mockReset();
    applicationsList.mockReset();
    featuresList.mockReset();
  });

  it('loads catalog when enabled with unitId', async () => {
    servicesList.mockResolvedValue([{ id: 's1', name: 'Svc' }] as never);
    applicationsList.mockResolvedValue([{ id: 'a1', name: 'App' }] as never);
    featuresList.mockResolvedValue([
      { id: 'f1', name: 'Feat', services: [{ id: 's1' }] },
    ] as never);

    const { result } = renderHook(() => useUnitCatalog('unit-1', true));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.serviceOptions).toEqual([{ value: 's1', label: 'Svc' }]);
    expect(result.current.applicationOptions).toEqual([{ value: 'a1', label: 'App' }]);
    expect(result.current.features).toHaveLength(1);
  });

  it('clears catalog when disabled', async () => {
    servicesList.mockResolvedValue([{ id: 's1', name: 'Svc' }] as never);
    applicationsList.mockResolvedValue([]);
    featuresList.mockResolvedValue([]);

    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => useUnitCatalog('unit-1', enabled),
      { initialProps: { enabled: true } },
    );

    await waitFor(() => expect(result.current.services).toHaveLength(1));

    rerender({ enabled: false });

    await waitFor(() => expect(result.current.services).toEqual([]));
  });

  it('appends application into catalog', async () => {
    servicesList.mockResolvedValue([]);
    applicationsList.mockResolvedValue([]);
    featuresList.mockResolvedValue([]);

    const { result } = renderHook(() => useUnitCatalog('unit-1', true));
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => {
      result.current.appendApplication({ id: 'a2', name: 'New' });
    });

    expect(result.current.applicationOptions).toEqual([{ value: 'a2', label: 'New' }]);
  });
});
