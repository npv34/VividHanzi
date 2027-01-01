import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { canSpeak, speak } from '../../speech/speech.ts'
import type { LessonExercise } from '../types.ts'
import { ListenMeaningQuestion } from './ListenMeaningQuestion.tsx'

vi.mock('../../speech/speech.ts', async (original) => ({ ...(await original<object>()), canSpeak: vi.fn(() => true), speak: vi.fn() }))
beforeEach(() => vi.mocked(speak).mockClear())

const translation = { vi: 'Tôi yêu bạn', en: 'I love you' }
const exercise: Extract<LessonExercise, { type: 'listen-meaning' }> = {
  type: 'listen-meaning',
  sentence: { words: [{ text: '我', pinyin: 'wǒ' }, { text: '爱', pinyin: 'ài' }, { text: '你', pinyin: 'nǐ' }], translation },
  options: [{ vi: 'Chào', en: 'Hello' }, translation, { vi: 'Trà', en: 'Tea' }, { vi: 'Sách', en: 'Book' }],
}

it('says the sentence without showing it, and shows it with the answer', async () => {
  const user = userEvent.setup()
  const onAnswer = vi.fn()
  renderWithProviders(<ListenMeaningQuestion exercise={exercise} onAnswer={onAnswer} />)
  expect(canSpeak).toHaveBeenCalled()
  expect(speak).toHaveBeenCalledWith('我爱你')
  expect(screen.queryByText('我爱你')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Hello/ }))
  await user.click(screen.getByRole('button', { name: 'Check' }))
  expect(screen.getByText('我爱你')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  expect(onAnswer).toHaveBeenCalledWith(false)
})

it('the right meaning is right', async () => {
  const user = userEvent.setup()
  const onAnswer = vi.fn()
  renderWithProviders(<ListenMeaningQuestion exercise={exercise} onAnswer={onAnswer} />)
  await user.click(screen.getByRole('button', { name: /I love you/ }))
  await user.click(screen.getByRole('button', { name: 'Check' }))
  expect(screen.getByText('Correct!')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  expect(onAnswer).toHaveBeenCalledWith(true)
})
