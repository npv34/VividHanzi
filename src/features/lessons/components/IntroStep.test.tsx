import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import type { StudyItem } from '../../dictionary/studyItem.ts'
import { IntroStep } from './IntroStep.tsx'

const recorder = vi.hoisted(() => ({ startRecording: vi.fn(async () => ({ stop: async () => new Blob(['a']), ended: new Promise<Blob>(() => {}) })) }))
vi.mock('../../speech/recorder.ts', () => ({ ...recorder, canRecord: () => true }))
const tones = vi.hoisted(() => ({ calls: [] as { word?: boolean; text: string; pinyin?: string; readyTip?: string }[] }))
vi.mock('./PronunciationPractice.tsx', () => ({
  PronunciationPractice: ({ word, sentence, readyTip, ownVoice, rec }: { word?: boolean; sentence: { words: { text: string; pinyin?: string }[] }; readyTip?: string; ownVoice?: React.ReactNode; rec: { record: () => void; stop: () => void; blob?: Blob } }) => {
    tones.calls.push({ word, text: sentence.words[0]!.text, pinyin: sentence.words[0]!.pinyin, readyTip })
    return (
      <div>
        <button type="button" onClick={() => void rec.record()}>Record</button>
        <button type="button" onClick={() => void rec.stop()}>Stop</button>
        {rec.blob && <p>recorded</p>}
        {ownVoice}
      </div>
    )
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
  it('practises the word as a word, with the tone tip of its first syllable and my voice after recording', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }))
    const user = userEvent.setup()
    const item = { kind: 'character', entry: { id: '好', hanzi: '好', pinyin: ['hǎo', 'hào'], meanings: { en: ['good'] } } } as never
    renderWithProviders(<IntroStep item={item} onContinue={() => {}} />)
    expect(tones.calls.at(-1)).toEqual({ word: true, text: '好', pinyin: 'hǎo', readyTip: 'Dip low, then come up a little.' })
    expect(screen.queryByRole('button', { name: 'Play my voice' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Record' }))
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(await screen.findByText('recorded')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Play my voice' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled()
  })


  it('two third tones: the first is said, and its tip is, as a second tone', () => {
    const hello = { kind: 'word', entry: { id: '你好', hanzi: '你好', pinyin: 'nǐ hǎo', meanings: { en: ['hello'] } } } as never
    renderWithProviders(<IntroStep item={hello} onContinue={() => {}} />)
    expect(screen.getByText('Tone 3, said as tone 2')).toBeInTheDocument()
    expect(screen.getByText('Tone 3')).toBeInTheDocument()
    expect(tones.calls.at(-1)?.readyTip).not.toBe('Dip low, then come up a little.')
  })

  it('names the tone of each syllable under the pinyin, and hides both on request', async () => {
    const user = userEvent.setup()
    const sir = { kind: 'word', entry: { id: '先生', hanzi: '先生', pinyin: 'xiān sheng', meanings: { en: ['Mr.'] }, hskLevel: 1 } } as never
    renderWithProviders(<IntroStep item={sir} onContinue={() => {}} />)
    expect(screen.getByText('Tone 1')).toBeInTheDocument()
    expect(screen.getByText('Neutral tone')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Hide pinyin' }))
    expect(screen.queryByText('Tone 1')).not.toBeInTheDocument()
    expect(screen.queryByText('xiān sheng')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show pinyin' })).toBeInTheDocument()
  })
})
