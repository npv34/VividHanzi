import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useCanSpeak, useCanSpeakVietnamese } from './useCanSpeak.ts'

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['Chinese', useCanSpeak, 'zh-CN'],
  ['Vietnamese', useCanSpeakVietnamese, 'vi-VN'],
])('turns true when the %s voices arrive after the first render (Chrome)', (_name, useVoice, lang) => {
  let voices: { lang: string }[] = []
  const listeners: (() => void)[] = []
  vi.stubGlobal('speechSynthesis', {
    getVoices: () => voices,
    addEventListener: (_: string, fn: () => void) => listeners.push(fn),
    removeEventListener() {},
  })
  const { result } = renderHook(() => useVoice())
  expect(result.current).toBe(false)
  voices = [{ lang }]
  act(() => listeners.forEach((fn) => fn()))
  expect(result.current).toBe(true)
})
