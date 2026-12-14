import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import type { StudyItem } from '../../dictionary/studyItem.ts'
import { IntroStep } from './IntroStep.tsx'

const recorder = vi.hoisted(() => ({ startRecording: vi.fn(async () => ({ stop: async () => new Blob(['a']) })) }))
vi.mock('../../speech/recorder.ts', () => ({ ...recorder, canRecord: () => true }))
const tones = vi.hoisted(() => ({ calls: [] as { word?: boolean; text: string; pinyin?: string }[] }))
vi.mock('./ToneCheck.tsx', () => ({
  ToneCheck: ({ word, sentence }: { word?: boolean; sentence: { words: { text: string; pinyin?: string }[] } }) => {
    tones.calls.push({ word, text: sentence.words[0]!.text, pinyin: sentence.words[0]!.pinyin })
    return <p>tone check</p>
  },
}))

const word = (hanzi: string, meaning: string): StudyItem =>
  ({ kind: 'word', entry: { id: hanzi, hanzi, pinyin: 'x', meanings: { en: [meaning] }, hskLevel: 1 } }) as never

describe('IntroStep', () => {
  it('shows the picture of a pictured word, with no alt text', () => {
    const { container } = renderWithProviders(<IntroStep item={word('猫', 'cat')} onContinue={() => {}} />)
    expect(container.querySelector('img')).toHaveAttribute('src', expect.stringContaining('word-images/1f408.svg'))
    expect(container.querySelector('img')).toHaveAttribute('alt', '')
  })
  it('shows none for a word without one', () => {
    const { container } = renderWithProviders(<IntroStep item={word('爱', 'love')} onContinue={() => {}} />)
    expect(screen.getByText('love')).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
  })
  it('records the word and checks its tones as a word; nothing before the first recording', async () => {
    const user = userEvent.setup()
    const item = { kind: 'character', entry: { id: '好', hanzi: '好', pinyin: ['hǎo', 'hào'], meanings: { en: ['good'] } } } as never
    renderWithProviders(<IntroStep item={item} onContinue={() => {}} />)
    expect(screen.queryByText('tone check')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Record' }))
    await user.click(await screen.findByRole('button', { name: 'Stop' }))

    expect(await screen.findByText('tone check')).toBeInTheDocument()
    // the first reading of a character with several
    expect(tones.calls.at(-1)).toEqual({ word: true, text: '好', pinyin: 'hǎo' })
  })
})
