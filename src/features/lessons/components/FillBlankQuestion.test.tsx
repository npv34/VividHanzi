import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { LessonExercise } from '../types.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { FillBlankQuestion } from './FillBlankQuestion.tsx'

const exercise: Extract<LessonExercise, { type: 'fill-blank' }> = {
  type: 'fill-blank',
  sentence: { words: [{ text: '我' }, { text: '爱' }, { text: '你' }], translation: { vi: 'x', en: 'I love you' }, blank: 1 },
  options: ['爱', '吃', '看', '喝'],
  answer: '爱',
}

describe('FillBlankQuestion', () => {
  it('shows the blank, grades a right pick', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<FillBlankQuestion exercise={exercise} onAnswer={onAnswer} />)
    expect(screen.getByText('我＿＿你')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '爱' }))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('Correct!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledWith(true)
  })

  it('a wrong pick shows the full sentence and its translation', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<FillBlankQuestion exercise={exercise} onAnswer={onAnswer} />)
    await user.click(screen.getByRole('button', { name: '吃' }))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('我爱你')).toBeInTheDocument()
    expect(screen.getAllByText('I love you').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledWith(false)
  })
})
