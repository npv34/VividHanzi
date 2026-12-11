import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LessonSentence } from '../../content/course.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { SpeakStep } from './SpeakStep.tsx'

const recorder = vi.hoisted(() => ({
  startRecording: vi.fn(),
  canRecognize: vi.fn(() => false),
  recognizeOnce: vi.fn(async (_signal?: AbortSignal): Promise<{ heard: string } | { error: 'blocked' | 'unavailable' }> => ({ heard: '' })),
}))
vi.mock('../../speech/recorder.ts', () => ({ ...recorder, canRecord: () => true }))
const voice = vi.hoisted(() => ({ speakLines: vi.fn(), canSpeak: true }))
vi.mock('../../speech/useCanSpeak.ts', () => ({ useCanSpeak: () => voice.canSpeak }))
vi.mock('../../speech/speech.ts', async (original) => ({
  ...(await original<typeof import('../../speech/speech.ts')>()),
  speakLines: voice.speakLines,
}))

/** A fake <audio>: records each play() and whether it was muted then. */
class FakeAudio {
  static plays: { muted: boolean }[] = []
  muted = false
  currentTime = 0
  play() {
    FakeAudio.plays.push({ muted: this.muted })
    return Promise.resolve()
  }
  pause() {}
}

const sentence: LessonSentence = {
  words: [{ text: '我', pinyin: 'wǒ' }, { text: '喜欢', pinyin: 'xǐhuan' }, { text: '喝茶', pinyin: 'hē chá' }, { text: '。' }],
  translation: { vi: 'Tôi thích uống trà.', en: 'I like drinking tea.' },
}

beforeEach(() => {
  FakeAudio.plays = []
  voice.speakLines.mockReset()
  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }))
  recorder.startRecording.mockResolvedValue({ stop: async () => new Blob(['a']) })
  recorder.canRecognize.mockReturnValue(false)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('SpeakStep', () => {
  it('shows the sentence and goes on with Continue', async () => {
    const onContinue = vi.fn()
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={onContinue} />)

    expect(screen.getByRole('heading', { name: 'Say this sentence' })).toBeInTheDocument()
    expect(screen.getByText('我喜欢喝茶。')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Continue' }))
    expect(onContinue).toHaveBeenCalledOnce()
  })

  it('records, then offers to play the learner back', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)

    expect(screen.queryByRole('button', { name: 'Play my voice' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Record' }))
    await user.click(await screen.findByRole('button', { name: 'Stop' }))
    expect(await screen.findByRole('button', { name: 'Play my voice' })).toBeInTheDocument()
    expect(recorder.startRecording).toHaveBeenCalledWith(15_000)
  })

  it('with the microphone blocked says so and still goes on', async () => {
    const user = userEvent.setup()
    const onContinue = vi.fn()
    recorder.startRecording.mockRejectedValue(new Error('NotAllowedError'))
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={onContinue} />)

    await user.click(screen.getByRole('button', { name: 'Record' }))
    expect(await screen.findByText('The microphone is blocked or missing. You can go on.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onContinue).toHaveBeenCalledOnce()
  })

  it('offers no machine check without speech recognition', () => {
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Does the machine understand?' })).not.toBeInTheDocument()
  })

  it('shows what the machine heard, saying tones are not graded', async () => {
    recorder.canRecognize.mockReturnValue(true)
    recorder.recognizeOnce.mockResolvedValue({ heard: '我喜欢喝茶' })
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)

    expect(screen.getByText(/Tones are not graded/)).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Does the machine understand?' }))
    expect(await screen.findByText('Machine heard: 我喜欢喝茶')).toBeInTheDocument()
  })

  it('records once on a double tap, while the microphone is starting', async () => {
    const user = userEvent.setup()
    let open: (rec: { stop: () => Promise<Blob> }) => void = () => {}
    recorder.startRecording.mockReturnValue(new Promise((resolve) => (open = resolve)))
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)

    await user.dblClick(screen.getByRole('button', { name: 'Record' }))
    expect(recorder.startRecording).toHaveBeenCalledOnce()
    open({ stop: async () => new Blob(['a']) })
  })

  it('releases a microphone that opens after the step is left', async () => {
    const user = userEvent.setup()
    let open: (rec: { stop: () => Promise<Blob> }) => void = () => {}
    recorder.startRecording.mockReturnValue(new Promise((resolve) => (open = resolve)))
    const stop = vi.fn(async () => new Blob(['a']))
    const view = renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Record' }))
    view.unmount()
    open({ stop })
    await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce())
  })

  it('stops listening when the step is left', async () => {
    recorder.canRecognize.mockReturnValue(true)
    let signal: AbortSignal | undefined
    recorder.recognizeOnce.mockImplementation((s?: AbortSignal) => {
      signal = s
      return new Promise(() => {})
    })
    const view = renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)

    await userEvent.setup().click(screen.getByRole('button', { name: 'Does the machine understand?' }))
    view.unmount()
    expect(signal?.aborted).toBe(true)
  })

  it('tells a blocked microphone or a missing service apart from hearing nothing', async () => {
    const user = userEvent.setup()
    recorder.canRecognize.mockReturnValue(true)
    recorder.recognizeOnce.mockResolvedValueOnce({ error: 'blocked' }).mockResolvedValueOnce({ error: 'unavailable' })
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Does the machine understand?' }))
    expect(await screen.findByText('The microphone is blocked or missing. You can go on.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Does the machine understand?' }))
    expect(await screen.findByText('The speech service is not available right now.')).toBeInTheDocument()
    expect(screen.queryByText('The machine heard nothing.')).not.toBeInTheDocument()
  })

  it('plays the learner after the model only when the model was read to the end', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Record' }))
    await user.click(await screen.findByRole('button', { name: 'Stop' }))

    await user.click(await screen.findByRole('button', { name: 'Model, then me' }))
    const cut = voice.speakLines.mock.calls.at(-1)![1] as (completed: boolean) => void
    cut(false)
    await vi.waitFor(() => expect(FakeAudio.plays).toHaveLength(1)) // only the silent unlock
    expect(FakeAudio.plays[0]!.muted).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Model, then me' }))
    const read = voice.speakLines.mock.calls.at(-1)![1] as (completed: boolean) => void
    read(true)
    await vi.waitFor(() => expect(FakeAudio.plays).toHaveLength(3))
    expect(FakeAudio.plays[2]!.muted).toBe(false)
  })
})
