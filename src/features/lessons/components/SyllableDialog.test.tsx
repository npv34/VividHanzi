import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LessonSentence } from '../../content/course.ts'
import type { ScoreResult } from '../../speech/pronunciation/scorer.ts'
import { PronunciationPractice } from './PronunciationPractice.tsx'

const fake = vi.hoisted(() => ({ score: vi.fn(), play: vi.fn() }))
vi.mock('../../speech/pronunciation/scorer.ts', () => ({
  scorer: { getState: () => state, subscribe: () => () => {}, load: vi.fn(async () => {}), score: fake.score, scoreSamples: () => new Promise(() => {}) },
  wasInstalled: () => false,
  // Half a second of a steady voice
  decodeRecording: async () => Float32Array.from({ length: 16_000 }, (_, i) => 0.2 * Math.sin((2 * Math.PI * 200 * i) / 16_000)),
}))
const state = { status: 'ready', lang: 'zh' }
vi.mock('../../speech/recorder.ts', () => ({ startRecording: async () => ({ stop: async () => new Blob(['again']), ended: new Promise<Blob>(() => {}) }) }))
vi.mock('../../speech/speech.ts', () => ({ speakMixed: vi.fn(), stopSpeaking: vi.fn() }))
vi.mock('../../speech/playSamples.ts', () => ({ playSamples: fake.play }))
vi.mock('../../sounds/useFeedbackSound.ts', () => ({ useFeedbackSound: vi.fn() }))

const words = (...list: [text: string, pinyin: string][]): LessonSentence => ({ words: list.map(([text, pinyin]) => ({ text, pinyin })), translation: { vi: '' } })
/** A result for characters in order: the tone each should have, the one heard, and where. */
const heard = (...list: [char: string, expected: number, heard: number][]): ScoreResult => ({
  prob: 0.9,
  words: list.map(([text, tone_expected, tone_heard], i) => ({
    text, prob: 0.9, omitted: false, start: i * 0.3, end: i * 0.3 + 0.1,
    syllables: [{ text, tone_expected, tone_heard, tone_prob: tone_expected === tone_heard ? 0.9 : 0.01, start: i * 0.3, end: i * 0.3 + 0.1 }],
  })),
})
const rec = { phase: 'idle' as const, micBlocked: false, blob: new Blob(['whole']), level: 0, heardNothing: false, record: vi.fn(async () => undefined), stop: vi.fn(async () => {}), left: { current: false } }
const show = (sentence: LessonSentence) => render(<PronunciationPractice sentence={sentence} rec={rec} />)
const sayAgain = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
  await user.click(screen.getByRole('button', { name: `Say ${text} again` }))
  await user.click(await screen.findByRole('button', { name: 'Stop' }))
}

beforeEach(() => {
  fake.score.mockReset()
  fake.play.mockReset()
  rec.record.mockClear()
})

describe('SyllableDialog', () => {
  it('a tap on the wrong character tells what was heard, draws it beside the tone, and how to say it', async () => {
    const user = userEvent.setup()
    fake.score.mockResolvedValue(heard(['我', 3, 3], ['四', 4, 1]))
    show(words(['我', 'wǒ'], ['四', 'sì']))
    await user.click(await screen.findByRole('button', { name: /四.*wrong tone/ }))
    expect(screen.getByRole('dialog', { name: '四 · sì' })).toBeInTheDocument()
    expect(screen.getByText('It should be tone 4. 四 sì: sounded like tone 1')).toBeInTheDocument()
    expect(screen.getByText('Fall quickly and firmly.')).toBeInTheDocument()
    expect(await screen.findByTestId('my-curve')).toBeInTheDocument()
    // Only that character is heard, not the whole recording
    await user.click(screen.getByRole('button', { name: 'My voice' }))
    expect(fake.play.mock.calls[0]![0].length).toBeLessThan(16_000 * 0.6)
  })

  it('a right character opens nothing', async () => {
    fake.score.mockResolvedValue(heard(['我', 3, 3], ['四', 4, 1]))
    show(words(['我', 'wǒ'], ['四', 'sì']))
    await userEvent.setup().click(await screen.findByRole('button', { name: /^wǒ.*right/ }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('said right again, it is fixed and the next wrong one is offered, then all are done', async () => {
    const user = userEvent.setup()
    fake.score.mockResolvedValueOnce(heard(['四', 4, 1], ['是', 4, 4], ['四', 4, 2]))
    show(words(['四', 'sì'], ['是', 'shì'], ['四', 'sì']))
    await user.click(await screen.findByRole('button', { name: 'Practise 四' }))
    fake.score.mockResolvedValueOnce(heard(['四', 4, 4]))
    await sayAgain(user, '四')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    // The same character further on is still wrong
    expect(screen.getByText('fixed').parentElement).toHaveTextContent('四')
    expect(screen.getByText('wrong tone').parentElement).toHaveTextContent('四')
    expect(screen.getAllByText('Almost: 2 of 3 characters').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Practise 四' }))
    fake.score.mockResolvedValueOnce(heard(['四', 4, 4]))
    await sayAgain(user, '四')
    expect((await screen.findAllByText('You fixed them all, well done!')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /^Practise/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Say it again' })).toHaveFocus()
  })

  it('plays nothing while it records, or the model would be checked as the learner', async () => {
    const user = userEvent.setup()
    fake.score.mockResolvedValue(heard(['我', 3, 3], ['四', 4, 1]))
    show(words(['我', 'wǒ'], ['四', 'sì']))
    await user.click(await screen.findByRole('button', { name: 'Practise 四' }))
    await user.click(screen.getByRole('button', { name: 'Say 四 again' }))
    await screen.findByRole('button', { name: 'Stop' })
    expect(screen.getByRole('button', { name: 'Listen to 四' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'My voice' })).toBeDisabled()
  })

  it('still wrong, it stays open with what was heard this time', async () => {
    const user = userEvent.setup()
    fake.score.mockResolvedValueOnce(heard(['我', 3, 3], ['四', 4, 1]))
    show(words(['我', 'wǒ'], ['四', 'sì']))
    await user.click(await screen.findByRole('button', { name: 'Practise 四' }))
    fake.score.mockResolvedValueOnce(heard(['四', 4, 2]))
    await sayAgain(user, '四')
    expect(await screen.findByText('Not yet, try again')).toBeInTheDocument()
    expect(await screen.findByText('It should be tone 4. 四 sì: sounded like tone 2')).toBeInTheDocument()
    expect(fake.score.mock.calls[1]![1]).toMatchObject({ text: '四' })
  })

  it('a tone its neighbour changes is practised in the sentence', async () => {
    const user = userEvent.setup()
    fake.score.mockResolvedValue(heard(['很', 2, 3], ['好', 3, 3]))
    show(words(['很', 'hěn'], ['好', 'hǎo']))
    await user.click(await screen.findByRole('button', { name: 'Practise 很' }))
    expect(screen.queryByRole('button', { name: 'Say 很 again' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Say the sentence again' }))
    expect(rec.record).toHaveBeenCalledOnce()
  })
})
