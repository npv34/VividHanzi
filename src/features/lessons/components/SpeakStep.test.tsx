import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LessonSentence } from '../../content/course.ts'
import { memoryStorage } from '../../../test/memoryStorage.ts'
import { DEFAULT_SETTINGS, saveSettings } from '../../settings/settings.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { SpeakStep } from './SpeakStep.tsx'

const recorder = vi.hoisted(() => ({
  startRecording: vi.fn(),
}))
vi.mock('../../speech/recorder.ts', () => ({ ...recorder, canRecord: () => true }))
const voice = vi.hoisted(() => ({ speakLines: vi.fn(), speak: vi.fn(), canSpeak: true }))
vi.mock('../../speech/useCanSpeak.ts', () => ({ useCanSpeak: () => voice.canSpeak }))
vi.mock('../../speech/speech.ts', async (original) => ({
  ...(await original<typeof import('../../speech/speech.ts')>()),
  speakLines: voice.speakLines,
  speak: voice.speak,
  canSpeak: () => voice.canSpeak,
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
  voice.speak.mockReset()
  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }))
  recorder.startRecording.mockResolvedValue({ stop: async () => new Blob(['a']) })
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

  it('reads the sentence once when it opens, unless reading aloud is off', () => {
    const { unmount } = renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)
    expect(voice.speak).toHaveBeenCalledExactlyOnceWith('我喜欢喝茶。')
    unmount()
    voice.speak.mockReset()
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, autoSpeak: false }, storage)
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />, { storage })
    expect(voice.speak).not.toHaveBeenCalled()
  })

  it('records, then offers to play the learner back', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)

    expect(screen.queryByRole('button', { name: 'Play my voice' })).not.toBeInTheDocument()
    const recordButton = screen.getByRole('button', { name: 'Record' })
    expect(recordButton.textContent).toBe('') // icon only; the name lives in aria-label
    await user.click(recordButton)
    expect(await screen.findByText('Listening… tap to stop')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(await screen.findByRole('button', { name: 'Play my voice' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Model, then me' })).toBeInTheDocument()
    expect(screen.queryByText('Listening… tap to stop')).not.toBeInTheDocument()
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

  it('has no recognition button and shows the privacy line', () => {
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Does the machine understand?' })).not.toBeInTheDocument()
    expect(screen.getByText('Your voice stays on this device.')).toBeInTheDocument()
  })

  it('starts ready with the sentence tip and Tap to start; Continue works while ready and while recording', async () => {
    const user = userEvent.setup()
    const onContinue = vi.fn()
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={onContinue} />)
    expect(screen.getByText('Tip: Listen to the model first, then say the whole sentence.')).toBeInTheDocument()
    expect(screen.getByText('Tap to start')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Record' }))
    await screen.findByText('Listening… tap to stop')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onContinue).toHaveBeenCalledOnce()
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
