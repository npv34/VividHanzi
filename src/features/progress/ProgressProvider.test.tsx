import { act, cleanup, configure, render, screen } from '@testing-library/react'
import { useEffect } from 'react'
import { describe, expect, it } from 'vitest'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { useProgress, type ProgressContextValue } from './progressContext.ts'
import { ProgressProvider } from './ProgressProvider.tsx'
import { recordAnswer, resetProgress } from './progress.ts'
import { loadProgress, PROGRESS_STORAGE_KEY, saveProgress } from './storage.ts'
import type { ProgressData } from './types.ts'

/** Renders the provider and returns a function to read the current context. */
function renderProvider(storage = memoryStorage()) {
  const latest: { value?: ProgressContextValue } = {}
  function Probe() {
    const context = useProgress()
    useEffect(() => {
      latest.value = context
    })
    return <p>{Object.keys(context.progress.items).join(',')}</p>
  }
  render(
    <ProgressProvider storage={storage}>
      <Probe />
    </ProgressProvider>,
  )
  return () => latest.value!
}

describe('ProgressProvider', () => {
  it('records answers and saves them to storage', () => {
    const storage = memoryStorage()
    const getContext = renderProvider(storage)

    act(() => getContext().recordAnswer('char:你', true))

    expect(screen.getByText('char:你')).toBeInTheDocument()
    expect(loadProgress(storage).items['char:你']).toMatchObject({ timesSeen: 1, timesCorrect: 1 })
  })

  it('records a lesson question once per answer, also under StrictMode', () => {
    configure({ reactStrictMode: true })
    try {
      const storage = memoryStorage()
      const getContext = renderProvider(storage)
      const key = '["listen-choice","word:好"]'
      act(() => getContext().recordQuestion(key, false))
      expect(loadProgress(storage).mistakes[key]).toMatchObject({ wrong: 1 })
      expect(loadProgress(storage).activity).toEqual({})
    } finally {
      configure({ reactStrictMode: false })
    }
  })

  it('loads saved progress on startup', () => {
    const storage = memoryStorage()
    const first = renderProvider(storage)
    act(() => first().recordAnswer('word:你好', false))
    cleanup()

    const getContext = renderProvider(storage)

    expect(getContext().progress.items['word:你好']).toMatchObject({ timesWrong: 1 })
  })

  it('"resetProgress" clears everything', () => {
    const storage = memoryStorage()
    const getContext = renderProvider(storage)
    act(() => getContext().recordAnswer('char:你', true))

    act(() => getContext().resetProgress())

    expect(getContext().progress).toEqual({ items: {}, writing: {}, writingTaught: {}, activity: {}, excluded: {}, mistakes: {}, resetAt: expect.any(String) })
    expect(loadProgress(storage)).toEqual({ items: {}, writing: {}, writingTaught: {}, activity: {}, excluded: {}, mistakes: {}, resetAt: expect.any(String) })
  })

  it('takes over what another tab saved, so an answer here does not undo a deletion there', () => {
    const storage = memoryStorage()
    const getContext = renderProvider(storage)
    act(() => getContext().recordAnswer('char:你', true))
    const changed = (newValue: string | null) => act(() => void window.dispatchEvent(new StorageEvent('storage', { key: PROGRESS_STORAGE_KEY, newValue })))

    saveProgress(resetProgress(new Date()), storage)
    changed(storage.getItem(PROGRESS_STORAGE_KEY))
    act(() => getContext().recordAnswer('char:好', true))
    expect(Object.keys(loadProgress(storage).items)).toEqual(['char:好'])
    expect(loadProgress(storage).resetAt).toBeDefined()

    // Cleared by a sign-out: that tab reloads this one; nothing is written back meanwhile
    storage.removeItem(PROGRESS_STORAGE_KEY)
    changed(null)
    expect(storage.getItem(PROGRESS_STORAGE_KEY)).toBeNull()
  })

  it('a tab still running an app from before the book does not empty it, and the two do not answer each other for ever', () => {
    const storage = memoryStorage()
    const getContext = renderProvider(storage)
    const key = '["listen-choice","word:好"]'
    /** The old app saves what it knows of the stored progress. */
    const oldTabSaves = (change: (progress: ProgressData) => ProgressData) => {
      const { mistakes: _, ...known } = change(loadProgress(storage))
      const newValue = JSON.stringify({ version: 1, ...known })
      storage.setItem(PROGRESS_STORAGE_KEY, newValue)
      act(() => void window.dispatchEvent(new StorageEvent('storage', { key: PROGRESS_STORAGE_KEY, newValue })))
      return newValue
    }
    act(() => getContext().recordQuestion(key, false))

    const echo = oldTabSaves((progress) => progress)
    expect(getContext().progress.mistakes[key]).toMatchObject({ wrong: 1 })
    expect(storage.getItem(PROGRESS_STORAGE_KEY)).toBe(echo)

    oldTabSaves((progress) => recordAnswer(progress, 'char:你', true, new Date()))
    expect(getContext().progress.items['char:你']).toBeDefined()
    expect(loadProgress(storage).mistakes[key]).toMatchObject({ wrong: 1 })

    oldTabSaves((progress) => resetProgress(new Date(), progress))
    expect(getContext().progress.mistakes).toEqual({})
  })

  it('useProgress outside the provider throws a clear error', () => {
    function Orphan() {
      useProgress()
      return null
    }
    // React also logs the error to the console; we silence it in this test
    const originalError = console.error
    console.error = () => {}
    expect(() => render(<Orphan />)).toThrow('useProgress must be used within <ProgressProvider>')
    console.error = originalError
  })
})
