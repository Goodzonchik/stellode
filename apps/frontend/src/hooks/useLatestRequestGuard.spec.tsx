/**
 * @jest-environment jsdom
 */
import { renderHook } from '@testing-library/react';
import { useLatestRequestGuard } from './useLatestRequestGuard';

describe('useLatestRequestGuard', () => {
  it('marks earlier tokens stale after a newer begin', () => {
    const { result } = renderHook(() => useLatestRequestGuard());
    const isFirst = result.current();
    const isSecond = result.current();
    expect(isFirst()).toBe(false);
    expect(isSecond()).toBe(true);
  });

  it('keeps independent guards from invalidating each other', () => {
    const { result } = renderHook(() => ({
      beginLoad: useLatestRequestGuard(),
      beginLayout: useLatestRequestGuard(),
    }));
    const isLatestLoad = result.current.beginLoad();
    const isLatestLayout = result.current.beginLayout();
    result.current.beginLayout();
    expect(isLatestLoad()).toBe(true);
    expect(isLatestLayout()).toBe(false);
  });
});
