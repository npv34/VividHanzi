import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => vi.unstubAllGlobals())

it('re-renders on state changes', async () => {
  const worker = { postMessage: vi.fn(), onmessage: null as null | ((e: { data: unknown }) => void), onerror: null }
  vi.stubGlobal('Worker', function () { return worker })
  vi.resetModules()
  const { useScorer } = await import('./useScorer.ts')
  const { scorer } = await import('./scorer.ts')
  const { result } = renderHook(() => useScorer())
  expect(result.current).toEqual({ status: 'idle' })
  act(() => void scorer.load())
  expect(result.current).toEqual({ status: 'downloading', loaded: 0, total: 0 })
  act(() => worker.onmessage?.({ data: { type: 'ready' } }))
  expect(result.current).toEqual({ status: 'ready', lang: 'zh' })
})
