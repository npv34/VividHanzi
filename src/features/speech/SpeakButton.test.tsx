import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { SpeakButton } from './SpeakButton.tsx'

type Utterance = { text: string; onstart?: () => void; onend?: () => void; onerror?: (e: { error: string }) => void }
afterEach(() => vi.unstubAllGlobals())

it('shows Stop while it is heard, stops on a tap, and is back once read', async () => {
  const spoken: Utterance[] = []
  const synth = { getVoices: () => [{ lang: 'zh-CN' }], addEventListener() {}, resume() {}, speaking: false, pending: false, speak: (u: Utterance) => spoken.push(u), cancel: vi.fn(() => spoken.at(-1)?.onerror?.({ error: 'interrupted' })) }
  vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; constructor(text: string) { this.text = text } })
  const user = userEvent.setup()
  render(<SpeakButton text="你好" label="Listen again" className="" />)

  await user.click(screen.getByRole('button', { name: 'Listen again' }))
  expect(spoken.map((u) => u.text)).toEqual(['你好'])
  act(() => spoken[0]!.onstart?.())
  await user.click(screen.getByRole('button', { name: 'Stop' }))
  expect(synth.cancel).toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Listen again' })).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Listen again' }))
  act(() => {
    spoken[1]!.onstart?.()
    spoken[1]!.onend?.()
  })
  expect(screen.getByRole('button', { name: 'Listen again' })).toBeInTheDocument()
})

it('reads Korean as Korean, never with a Chinese voice', async () => {
  const spoken: (Utterance & { lang?: string })[] = []
  const synth = { getVoices: () => [{ lang: 'zh-CN', name: 'zh' }, { lang: 'ko-KR', name: 'ko' }], addEventListener() {}, resume() {}, speaking: false, pending: false, speak: (u: Utterance) => spoken.push(u), cancel: vi.fn() }
  vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; lang = ''; constructor(text: string) { this.text = text } })
  render(<SpeakButton text="모음" label="Listen again" className="" />)
  await userEvent.setup().click(screen.getByRole('button', { name: 'Listen again' }))
  expect(spoken.map((u) => [u.text, u.lang])).toEqual([['모음', 'ko-KR']])
})
