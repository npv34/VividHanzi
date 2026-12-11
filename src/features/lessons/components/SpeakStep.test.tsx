import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LessonSentence } from '../../content/course.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { SpeakStep } from './SpeakStep.tsx'

const recorder = vi.hoisted(() => ({
  startRecording: vi.fn(),
  canRecognize: vi.fn(() => false),
  recognizeOnce: vi.fn(async () => ''),
}))
vi.mock('../../speech/recorder.ts', () => ({ ...recorder, canRecord: () => true }))

const sentence: LessonSentence = {
  words: [{ text: '我', pinyin: 'wǒ' }, { text: '喜欢', pinyin: 'xǐhuan' }, { text: '喝茶', pinyin: 'hē chá' }, { text: '。' }],
  translation: { vi: 'Tôi thích uống trà.', en: 'I like drinking tea.' },
}

beforeEach(() => {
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
    recorder.recognizeOnce.mockResolvedValue('我喜欢喝茶')
    renderWithProviders(<SpeakStep sentence={sentence} onContinue={vi.fn()} />)

    expect(screen.getByText(/Tones are not graded/)).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Does the machine understand?' }))
    expect(await screen.findByText('Machine heard: 我喜欢喝茶')).toBeInTheDocument()
  })
})
