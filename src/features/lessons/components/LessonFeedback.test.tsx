import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { playSound } from '../../sounds/sounds.ts'
import { LessonFeedback } from './LessonFeedback.tsx'

vi.mock('../../sounds/sounds.ts', () => ({ playSound: vi.fn() }))

describe('LessonFeedback', () => {
  it('right: soft success panel, check icon, continue in success colour and focused', () => {
    renderWithProviders(<LessonFeedback correct answer="你好" onContinue={vi.fn()} />)
    expect(screen.getByText('Correct!')).toBeInTheDocument()
    expect(screen.queryByText('Correct answer')).not.toBeInTheDocument()
    // Outside a session frame the bottom bar renders in place, around the panel
    expect(screen.getByTestId('feedback-panel').parentElement).toHaveClass('bg-success-soft')
    expect(screen.getByTestId('feedback-icon')).toHaveClass('bg-success')
    const button = screen.getByRole('button', { name: 'Continue' })
    expect(button).toHaveClass('bg-success')
    expect(button).toHaveFocus()
  })

  it('wrong: soft danger panel, cross icon, the answer shown, continue in danger colour', () => {
    renderWithProviders(<LessonFeedback correct={false} answer="你好" onContinue={vi.fn()} />)
    expect(screen.getByText('Correct answer')).toBeInTheDocument()
    expect(screen.getByTestId('feedback-panel').parentElement).toHaveClass('bg-danger-soft')
    expect(screen.getByTestId('feedback-icon')).toHaveClass('bg-danger')
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveClass('bg-danger')
  })
})

describe('LessonFeedback sound', () => {
  it('plays correct for a right answer and wrong for a wrong one', () => {
    vi.mocked(playSound).mockClear()
    renderWithProviders(<LessonFeedback correct answer="你好" onContinue={vi.fn()} />)
    expect(playSound).toHaveBeenLastCalledWith('correct')
    renderWithProviders(<LessonFeedback correct={false} answer="你好" onContinue={vi.fn()} />)
    expect(playSound).toHaveBeenLastCalledWith('wrong')
  })
})
