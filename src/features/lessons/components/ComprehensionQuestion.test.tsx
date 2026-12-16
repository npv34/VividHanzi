import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { LessonExercise } from '../types.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { ComprehensionQuestion } from './ComprehensionQuestion.tsx'

const exercise: Extract<LessonExercise, { type: 'comprehension' }> = {
  type: 'comprehension',
  question: {
    prompt: { vi: 'Ai đi?', en: 'Who goes?' },
    options: [{ vi: 'a', en: 'Tom' }, { vi: 'b', en: 'Ann' }],
    answer: 1,
  },
}

describe('ComprehensionQuestion', () => {
  it('right option answers true', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<ComprehensionQuestion exercise={exercise} onAnswer={onAnswer} />)
    expect(screen.getByRole('heading', { name: 'Who goes?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ann' }))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledWith(true)
  })

  it('wrong option shows the right one and answers false', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<ComprehensionQuestion exercise={exercise} onAnswer={onAnswer} />)
    await user.click(screen.getByRole('button', { name: 'Tom' }))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('Correct answer')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledWith(false)
  })

  it('long options take a whole row on a phone', () => {
    const long = { ...exercise, question: { ...exercise.question, options: [{ vi: 'a', en: 'Tom goes to school' }, { vi: 'b', en: 'Ann' }] } }
    renderWithProviders(<ComprehensionQuestion exercise={long} onAnswer={() => {}} />)
    expect(screen.getByRole('list', { name: 'Options' })).toHaveClass('grid-cols-1')
    expect(screen.getByRole('list', { name: 'Options' })).not.toHaveClass('grid-cols-2')
  })

  it('with a dialogue, opens it folded, every line shown', async () => {
    const user = userEvent.setup()
    const line = (text: string) => ({ words: [{ text }], translation: { vi: text } })
    const dialogue = { title: line('对话'), level: null, tags: [], paragraphs: [{ sentences: [line('你好'), line('再见')] }], questions: [], vocabulary: [] }
    renderWithProviders(<ComprehensionQuestion exercise={{ ...exercise, dialogue }} onAnswer={() => {}} />)
    expect(screen.queryByText('你好')).not.toBeInTheDocument()
    await user.click(screen.getByText('Read the dialogue again'))
    expect(await screen.findByText('你好')).toBeInTheDocument()
    expect(screen.getByText('再见')).toBeInTheDocument()
  })
})
