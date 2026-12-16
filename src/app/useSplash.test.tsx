import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ContentContext, type PublishedContentState } from '../features/content/contentContext.ts'
import { SPLASH_MAX_MS, useSplash } from './useSplash.ts'

let state: PublishedContentState
const wrapper = ({ children }: { children: ReactNode }) => <ContentContext value={state}>{children}</ContentContext>
const waiting: PublishedContentState = { items: [], status: 'syncing', cacheRead: true }
const splash = () => document.getElementById('splash')

beforeEach(() => {
  vi.useFakeTimers()
  document.body.insertAdjacentHTML('beforeend', '<div id="splash"></div>')
})
afterEach(() => {
  splash()?.remove()
  vi.useRealTimers()
})

describe('useSplash', () => {
  it('stays while the first courses are on their way, and fades once they arrive', () => {
    state = waiting
    const { rerender } = renderHook(() => useSplash(), { wrapper })
    act(() => vi.advanceTimersByTime(1000))
    expect(splash()).not.toHaveClass('done')
    state = { ...waiting, items: [{ contentId: 'c' } as never] }
    rerender()
    act(() => vi.advanceTimersByTime(1))
    expect(splash()).toHaveClass('done')
    act(() => vi.advanceTimersByTime(200))
    expect(splash()).toBeNull()
  })
  it('never outlasts its limit on a slow network', () => {
    state = waiting
    renderHook(() => useSplash(), { wrapper })
    act(() => vi.advanceTimersByTime(SPLASH_MAX_MS + 200))
    expect(splash()).toBeNull()
  })
  it('goes at once without a server, and needs no splash in the page', () => {
    state = { items: [], status: 'ready', cacheRead: true }
    renderHook(() => useSplash(), { wrapper })
    act(() => vi.advanceTimersByTime(201))
    expect(splash()).toBeNull()
    expect(() => renderHook(() => useSplash(), { wrapper })).not.toThrow()
  })
})
