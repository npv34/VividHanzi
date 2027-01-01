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
  words: [{ text: '我', pinyin: 'wǒ' }, { text: '喜欢', pinyin: 'xǐ huan', meaning: { vi: 'thích', en: 'to like' } }, { text: '喝茶', pinyin: 'hē chá' }, { text: '。' }],
  translation: { vi: 'Tôi thích uống trà.', en: 'I like drinking tea.' },
}

beforeEach(() => {
  FakeAudio.plays = []
  voice.speakLines.mockReset()
  voice.speak.mockReset()
  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }))
  recorder.startRecording.mockResolvedValue({ stop: async () => new Blob(['a']), ended: new Promise<Blob>(() => {}) })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('SpeakStep', () => {
  it('shows the sentence and goes on with Continue', async () => {
    const onContinue = vi.fn()
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={onContinue} />)

    expect(screen.getByRole('heading', { name: 'Read this sentence aloud' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: '我喜欢喝茶。' })).toHaveTextContent('wǒ我xǐ喜huan欢hē喝chá茶。')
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

    expect(screen.queryByRole('button', { name: 'My voice' })).not.toBeInTheDocument()
    const recordButton = screen.getByRole('button', { name: 'Tap to speak' })
    await user.click(recordButton)
    expect(await screen.findByText('Listening, it stops when you finish')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(await screen.findByRole('button', { name: 'My voice' })).toBeInTheDocument()
    expect(screen.queryByText('Listening, it stops when you finish')).not.toBeInTheDocument()
    expect(recorder.startRecording).toHaveBeenCalledWith(15_000, expect.any(Function))
  })

  it('with the microphone blocked says so and still goes on', async () => {
    const user = userEvent.setup()
    const onContinue = vi.fn()
    recorder.startRecording.mockRejectedValue(new Error('NotAllowedError'))
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={onContinue} />)

    await user.click(screen.getByRole('button', { name: 'Tap to speak' }))
    expect(await screen.findByText('The microphone is blocked or missing. You can go on.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onContinue).toHaveBeenCalledOnce()
  })

  it('has no recognition button and shows the privacy line', () => {
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Does the machine understand?' })).not.toBeInTheDocument()
    expect(screen.getByText('Your voice stays on this device.')).toBeInTheDocument()
  })

  it('Continue works while ready and while recording', async () => {
    const user = userEvent.setup()
    const onContinue = vi.fn()
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={onContinue} />)
    expect(screen.getByText('It stops when you finish')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tap to speak' }))
    await screen.findByText('Listening, it stops when you finish')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onContinue).toHaveBeenCalledOnce()
  })

  it('a character can be heard on its own before reading, not while the microphone is open', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)
    voice.speak.mockReset()
    await user.click(screen.getByRole('button', { name: /喜/ }))
    expect(voice.speak).toHaveBeenCalledExactlyOnceWith('喜')
    // And tells what its word means
    expect(screen.getByText('to like')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tap to speak' }))
    await screen.findByText('Listening, it stops when you finish')
    expect(screen.queryByRole('button', { name: /喜/ })).not.toBeInTheDocument()
  })

  it('"I can\'t speak now" leaves the speaking; it is not offered where there is nothing to leave', async () => {
    const onCannotSpeak = vi.fn()
    const onContinue = vi.fn()
    const { unmount } = renderWithProviders(<SpeakStep sentence={sentence} onContinue={onContinue} onCannotSpeak={onCannotSpeak} />)
    await userEvent.setup().click(screen.getByRole('button', { name: "I can't speak now" }))
    expect(onCannotSpeak).toHaveBeenCalledOnce()
    expect(onContinue).not.toHaveBeenCalled()
    unmount()
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={onContinue} />)
    expect(screen.queryByRole('button', { name: "I can't speak now" })).not.toBeInTheDocument()
  })

  it('records once on a double tap, while the microphone is starting', async () => {
    const user = userEvent.setup()
    let open: (rec: { stop: () => Promise<Blob>; ended: Promise<Blob> }) => void = () => {}
    recorder.startRecording.mockReturnValue(new Promise((resolve) => (open = resolve)))
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)

    await user.dblClick(screen.getByRole('button', { name: 'Tap to speak' }))
    expect(recorder.startRecording).toHaveBeenCalledOnce()
    open({ stop: async () => new Blob(['a']), ended: new Promise<Blob>(() => {}) })
  })

  it('releases a microphone that opens after the step is left', async () => {
    const user = userEvent.setup()
    let open: (rec: { stop: () => Promise<Blob>; ended: Promise<Blob> }) => void = () => {}
    recorder.startRecording.mockReturnValue(new Promise((resolve) => (open = resolve)))
    const stop = vi.fn(async () => new Blob(['a']))
    const view = renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Tap to speak' }))
    view.unmount()
    open({ stop, ended: new Promise<Blob>(() => {}) })
    await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce())
  })

  it('has no "model, then me" button: the result shows the model and my voice apart', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Tap to speak' }))
    await user.click(await screen.findByRole('button', { name: 'Stop' }))
    expect(screen.queryByRole('button', { name: 'Model, then me' })).not.toBeInTheDocument()
  })

  it('hides the pinyin over the characters on request', async () => {
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Hide pinyin' }))
    expect(screen.getByRole('group', { name: '我喜欢喝茶。' })).toHaveTextContent('我喜欢喝茶。')
    expect(screen.queryByText('xǐ')).not.toBeInTheDocument()
  })
})
