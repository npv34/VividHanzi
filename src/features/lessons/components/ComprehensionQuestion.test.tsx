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
})
