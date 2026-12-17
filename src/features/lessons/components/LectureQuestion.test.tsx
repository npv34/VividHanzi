import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import type { AskBlock } from '../../content/lecture.ts'
import { LectureQuestion } from './LectureQuestion.tsx'

const speech = vi.hoisted(() => ({ canSpeak: vi.fn(() => true), speak: vi.fn(), speakMixed: vi.fn(), stopSpeaking: vi.fn() }))
vi.mock('../../speech/speech.ts', async (original) => ({ ...(await original<typeof import('../../speech/speech.ts')>()), ...speech }))

const block: AskBlock = {
  type: 'ask',
  question: { prompt: { vi: 'Thanh mấy?', en: 'Which tone?' }, options: [{ vi: 'Thanh 3', en: 'Tone 3' }, { vi: 'Thanh 4', en: 'Tone 4' }], answer: 0 },
  listen: '马',
  explain: { vi: 'Xuống rồi lên.', en: 'Down, then up.' },
}

describe('LectureQuestion', () => {
  it('plays what there is to hear by itself, once, and nothing in a question without sound', () => {
    speech.speak.mockClear()
    const { unmount } = renderWithProviders(<LectureQuestion block={block} onAnswer={() => {}} />)
    expect(speech.speak).toHaveBeenCalledExactlyOnceWith('马')
    unmount()
    speech.speak.mockClear()
    const { listen: _, ...silent } = block
    renderWithProviders(<LectureQuestion block={silent} onAnswer={() => {}} />)
    expect(speech.speak).not.toHaveBeenCalled()
  })

  it('the listen button plays the hanzi to hear', async () => {
    renderWithProviders(<LectureQuestion block={block} onAnswer={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Listen again' }))
    expect(speech.speakMixed).toHaveBeenCalledWith([{ lang: 'zh', text: '马' }], expect.any(Function))
  })

  it('has no listen button without something to hear', () => {
    renderWithProviders(<LectureQuestion block={{ ...block, listen: undefined }} onAnswer={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Listen again' })).not.toBeInTheDocument()
  })

  it('explains only after checking; a wrong option answers false with the right one shown', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<LectureQuestion block={block} onAnswer={onAnswer} />)
    expect(screen.getByRole('heading', { name: 'Which tone?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tone 4' }))
    expect(screen.queryByText('Down, then up.')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('Down, then up.')).toBeInTheDocument()
    expect(screen.getByTestId('feedback-panel')).toHaveTextContent('Tone 3')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('the right option answers true', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<LectureQuestion block={block} onAnswer={onAnswer} />)
    await user.click(screen.getByRole('button', { name: 'Tone 3' }))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(true)
  })
})
