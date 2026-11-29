/**
 * @jest-environment jsdom
 */
import { renderHook, waitFor } from '@testing-library/react';
import { featureVersionsApi } from '../../../api/feature-versions-api';
import { useFeatureVersions } from './useFeatureVersions';

jest.mock('../../../api/feature-versions-api', () => ({
  featureVersionsApi: { list: jest.fn() },
}));

const list = featureVersionsApi.list as jest.MockedFunction<typeof featureVersionsApi.list>;

describe('useFeatureVersions', () => {
  beforeEach(() => {
    list.mockReset();
  });

  it('loads versions for feature id', async () => {
    list.mockResolvedValue([{ id: 'fv1', version: 1, status: 'draft' }] as never);

    const { result } = renderHook(() => useFeatureVersions('feat-1', true));

    await waitFor(() => expect(result.current.fvOptions).toHaveLength(1));
    expect(result.current.fvOptions[0]).toEqual({
      value: 'fv1',
      label: 'v1 (draft)',
    });
  });

  it('clears when feature id is empty', async () => {
    list.mockResolvedValue([{ id: 'fv1', version: 1, status: 'draft' }] as never);

    const { result, rerender } = renderHook(
      ({ featureId }: { featureId: string | null }) => useFeatureVersions(featureId, true),
      { initialProps: { featureId: 'feat-1' as string | null } },
    );

    await waitFor(() => expect(result.current.featureVersions).toHaveLength(1));

    rerender({ featureId: null });

    await waitFor(() => expect(result.current.featureVersions).toEqual([]));
  });
});
