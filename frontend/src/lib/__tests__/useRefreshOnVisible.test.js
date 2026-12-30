import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import useRefreshOnVisible from '../useRefreshOnVisible'

function setVisibility(state) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

const advance = (ms) => act(() => vi.advanceTimersByTime(ms))

describe('useRefreshOnVisible', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('refreshes when the tab comes back, not when it is hidden', () => {
    const refresh = vi.fn()
    renderHook(() => useRefreshOnVisible(refresh, { intervalMs: 60000 }))
    advance(30000)
    setVisibility('hidden')
    expect(refresh).not.toHaveBeenCalled()
    setVisibility('visible')
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('skips data that is only a few seconds old', () => {
    const refresh = vi.fn()
    const { rerender } = renderHook(
      ({ updatedAt }) => useRefreshOnVisible(refresh, { intervalMs: 60000, updatedAt }),
      { initialProps: { updatedAt: null } },
    )
    advance(3000)
    setVisibility('visible')
    advance(27000)
    rerender({ updatedAt: new Date() })
    advance(3000)
    setVisibility('visible')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('sends one request when the timer and the visibility event fall together', () => {
    const refresh = vi.fn()
    renderHook(() => useRefreshOnVisible(refresh, { intervalMs: 60000 }))
    advance(60000)
    setVisibility('visible')
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('restarts the timer after a visibility refresh', () => {
    const refresh = vi.fn()
    renderHook(() => useRefreshOnVisible(refresh, { intervalMs: 60000 }))
    advance(55000)
    setVisibility('visible')
    advance(59000)
    expect(refresh).toHaveBeenCalledTimes(1)
    advance(1000)
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('stops after unmount', () => {
    const refresh = vi.fn()
    const { unmount } = renderHook(() => useRefreshOnVisible(refresh, { intervalMs: 60000 }))
    unmount()
    advance(120000)
    setVisibility('visible')
    expect(refresh).not.toHaveBeenCalled()
  })
})
