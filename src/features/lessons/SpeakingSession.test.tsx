import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import type { LessonSentence } from '../content/course.ts'
import { loadProgress } from '../progress/storage.ts'
import type { ScoreResult } from '../speech/pronunciation/scorer.ts'
import { SpeakingSession } from './SpeakingSession.tsx'

const fake = vi.hoisted(() => ({ score: vi.fn(), state: { status: 'ready', lang: 'zh' } as { status: string; lang?: string } }))
vi.mock('../speech/pronunciation/scorer.ts', () => ({
  scorer: { getState: () => fake.state, subscribe: () => () => {}, load: vi.fn(async () => {}), score: fake.score, scoreSamples: () => new Promise(() => {}) },
  wasInstalled: () => false,
  decodeRecording: () => new Promise(() => {}),
}))
vi.mock('../speech/recorder.ts', () => ({ canRecord: () => true, startRecording: async () => ({ stop: async () => new Blob(['a']), ended: new Promise<Blob>(() => {}) }) }))
vi.mock('../sounds/sounds.ts', () => ({ playSound: vi.fn() }))

const sentence = (...words: [string, string][]): LessonSentence => ({ words: words.map(([text, pinyin]) => ({ text, pinyin })), translation: { vi: 'x' } })
const heard = (...list: [char: string, expected: number, heard: number][]): ScoreResult => ({
  prob: 0.9,
  words: list.map(([text, tone_expected, tone_heard]) => ({ text, prob: 0.9, omitted: false, start: 0, end: 0.1, syllables: [{ text, tone_expected, tone_heard, tone_prob: tone_expected === tone_heard ? 0.9 : 0.01, start: 0, end: 0.1 }] })),
})
const two = [sentence(['四', 'sì'], ['是', 'shì'], ['去', 'qù']), sentence(['我', 'wǒ'], ['家', 'jiā'])]
type User = ReturnType<typeof userEvent.setup>
const say = async (user: User, button: string, result: ScoreResult) => {
  fake.score.mockResolvedValueOnce(result)
  await user.click(await screen.findByRole('button', { name: button }))
  await user.click(await screen.findByRole('button', { name: 'Stop' }))
}

beforeEach(() => {
  fake.score.mockReset()
  fake.state = { status: 'ready', lang: 'zh' }
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }))
})

describe('SpeakingSession', () => {
  it('ends with the sentences right, the tones, and the characters to say again, which can be put right there', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SpeakingSession sentences={two} onRestart={() => {}} onExit={() => {}} />)
    await say(user, 'Tap to speak', heard(['四', 4, 1], ['是', 4, 4], ['去', 4, 4]))
    await screen.findByRole('button', { name: 'Practise 四' })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await say(user, 'Tap to speak', heard(['我', 3, 3], ['家', 1, 1]))
    await screen.findAllByText('The whole sentence is right!')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect((await screen.findByText('sentences right')).parentElement).toHaveTextContent('1/2')
    expect(screen.getByText('put right').parentElement).toHaveTextContent('0')
    // Tone 4 was said three times; tones 3 and 1 once each: too few to tell
    expect(screen.getByText('Tone 4').parentElement).toHaveTextContent('2/3')
    expect(screen.queryByText('Tone 3')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Practise these' }))
    await say(user, 'Say 四 again', heard(['四', 4, 4]))
    await waitFor(() => expect(screen.getByText('put right').parentElement).toHaveTextContent('1'))
    expect(screen.queryByText('Say these again')).not.toBeInTheDocument()
  })

  it('a sentence read again and right counts as right', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SpeakingSession sentences={[two[1]!]} onRestart={() => {}} onExit={() => {}} />)
    await say(user, 'Tap to speak', heard(['我', 3, 3], ['家', 1, 4]))
    await say(user, 'Say the sentence again', heard(['我', 3, 3], ['家', 1, 1]))
    await screen.findAllByText('The whole sentence is right!')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect((await screen.findByText('sentences right')).parentElement).toHaveTextContent('1/1')
  })

  it('after a second reading, names what was still wrong then', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SpeakingSession sentences={[two[0]!]} onRestart={() => {}} onExit={() => {}} />)
    await say(user, 'Tap to speak', heard(['四', 4, 1], ['是', 4, 1], ['去', 4, 4]))
    await say(user, 'Say the sentence again', heard(['四', 4, 4], ['是', 4, 4], ['去', 4, 1]))
    await screen.findByRole('button', { name: 'Practise 去' })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByText('Say these again')
    expect(screen.getByRole('button', { name: /去/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /四/ })).not.toBeInTheDocument()
    // The tones are those of the first reading
    expect(screen.getByText('Tone 4').parentElement).toHaveTextContent('1/3')
  })

  it('one left aside does not keep the others from being practised', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SpeakingSession sentences={[two[0]!]} onRestart={() => {}} onExit={() => {}} />)
    await say(user, 'Tap to speak', heard(['四', 4, 1], ['是', 4, 1], ['去', 4, 4]))
    await screen.findByRole('button', { name: 'Practise 四' })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(await screen.findByRole('button', { name: 'Practise these' }))
    expect(screen.getByRole('dialog', { name: /^四/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Practise these' }))
    expect(screen.getByRole('dialog', { name: /^是/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: /四/ }))
    expect(screen.getByRole('dialog', { name: /^四/ })).toBeInTheDocument()
  })

  it('without the checker it only says how many sentences were practised', async () => {
    fake.state = { status: 'idle' }
    const user = userEvent.setup()
    renderWithProviders(<SpeakingSession sentences={two} onRestart={() => {}} onExit={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('You practised 2 sentences.')).toBeInTheDocument()
  })

  it('each sentence checked counts for the day once, and the end shows the goal; one not read does not', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    renderWithProviders(<SpeakingSession sentences={[...two, sentence(['好', 'hǎo'])]} onRestart={() => {}} onExit={() => {}} />, { storage })
    await say(user, 'Tap to speak', heard(['四', 4, 1], ['是', 4, 4], ['去', 4, 4]))
    await say(user, 'Say the sentence again', heard(['四', 4, 4], ['是', 4, 4], ['去', 4, 4]))
    await screen.findAllByText('The whole sentence is right!')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await say(user, 'Tap to speak', heard(['我', 3, 3], ['家', 1, 1]))
    await screen.findAllByText('The whole sentence is right!')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(Object.values(loadProgress(storage).activity)).toEqual([{ answers: 2, correct: 1 }])
    expect(await screen.findByRole('progressbar', { name: 'Daily goal: 2 of 20 answers' })).toBeInTheDocument()
    // Nothing else: no word is reviewed by being read aloud
    expect(loadProgress(storage).items).toEqual({})
  })
})
