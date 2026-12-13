import { act, fireEvent, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ShortcutsEnabledContext } from '../shortcuts.ts'
import { useCheckedChoice } from './useCheckedChoice.ts'

describe('useCheckedChoice', () => {
  it('grades the last pick once, on check; picks after that are ignored', () => {
    const onGrade = vi.fn()
    const { result } = renderHook(() => useCheckedChoice(4, onGrade, vi.fn()))

    act(() => result.current.select(1))
    act(() => result.current.select(2))
    expect(onGrade).not.toHaveBeenCalled()
    act(() => result.current.check())
    act(() => result.current.check())
    act(() => result.current.select(0))

    expect(onGrade).toHaveBeenCalledExactlyOnceWith(2)
    expect(result.current).toMatchObject({ selected: 2, checked: true })
  })

  it('keys 1-4 pick; Enter checks once, and does nothing before a pick', () => {
    const onGrade = vi.fn()
    const { result } = renderHook(() => useCheckedChoice(4, onGrade, vi.fn()))

    fireEvent.keyDown(document, { key: 'Enter' })
    expect(result.current.checked).toBe(false)

    fireEvent.keyDown(document, { key: '3' })
    expect(result.current.selected).toBe(2)
    fireEvent.keyDown(document, { key: 'Enter' })
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(onGrade).toHaveBeenCalledExactlyOnceWith(2)
  })

  it('once checked, Enter or Space continue', () => {
    const onContinue = vi.fn()
    const { result } = renderHook(() => useCheckedChoice(4, vi.fn(), onContinue))
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(onContinue).not.toHaveBeenCalled()

    act(() => result.current.select(0))
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(onContinue).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(onContinue).toHaveBeenCalledOnce()
    fireEvent.keyDown(document, { key: ' ' })
    expect(onContinue).toHaveBeenCalledTimes(2)
  })

  it('keys do nothing while shortcuts are off (dictionary open)', () => {
    const wrapper = ({ children }: { children: ReactNode }) => <ShortcutsEnabledContext value={false}>{children}</ShortcutsEnabledContext>
    const { result } = renderHook(() => useCheckedChoice(4, vi.fn(), vi.fn()), { wrapper })

    fireEvent.keyDown(document, { key: '1' })
    expect(result.current.selected).toBeNull()
  })
})
