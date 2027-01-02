import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { playSound } from '../../sounds/sounds.ts'
import { RunContext } from '../runContext.ts'
import { LessonFeedback } from './LessonFeedback.tsx'

vi.mock('../../sounds/sounds.ts', () => ({ playSound: vi.fn() }))

describe('LessonFeedback', () => {
  it('the character is glad, cheers a wrong answer on, and celebrates a run; screen readers do not hear of it', () => {
    const pose = (correct: boolean, run?: number) => {
      const { container, unmount } = renderWithProviders(<RunContext value={run}><LessonFeedback correct={correct} answer="你好" onContinue={vi.fn()} /></RunContext>)
      const mascot = container.ownerDocument.querySelector('[data-mascot]')!
      expect(mascot.closest('[aria-hidden]')).not.toBeNull()
      const name = mascot.getAttribute('data-mascot')
      unmount()
      return name
    }
    expect([pose(true), pose(false), pose(true, 4)]).toEqual(['happy', 'cheer', 'party'])
  })

  it('right: soft success panel, check icon, continue in success colour and focused', () => {
    renderWithProviders(<LessonFeedback correct answer="你好" onContinue={vi.fn()} />)
    expect(screen.getByText('Correct!')).toBeInTheDocument()
    expect(screen.queryByText('Correct answer')).not.toBeInTheDocument()
    // Outside a session frame the bottom bar renders in place, around the panel
    expect(screen.getByTestId('feedback-panel').parentElement!.parentElement).toHaveClass('bg-success-soft')
    expect(screen.getByTestId('feedback-icon')).toHaveClass('bg-success')
    const button = screen.getByRole('button', { name: 'Continue' })
    expect(button).toHaveClass('bg-success')
    expect(button).toHaveFocus()
  })

  it('wrong: soft danger panel, cross icon, the answer shown, continue in danger colour', () => {
    renderWithProviders(<LessonFeedback correct={false} answer="你好" onContinue={vi.fn()} />)
    expect(screen.getByText('Correct answer')).toBeInTheDocument()
    expect(screen.getByTestId('feedback-panel').parentElement!.parentElement).toHaveClass('bg-danger-soft')
    expect(screen.getByTestId('feedback-icon')).toHaveClass('bg-danger')
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveClass('bg-danger')
  })
})

describe('LessonFeedback grammar', () => {
  const note = { id: 'le', word: '了', pinyin: 'le', title: 'Completed action', pattern: 'Verb + 了', explanation: 'It happened.', examples: [], reference: null }
  it('explains a wrong answer, not a right one', () => {
    renderWithProviders(<LessonFeedback correct={false} answer="他走了" note={note} onContinue={vi.fn()} />)
    expect(screen.getByText('Verb + 了')).toBeInTheDocument()
    expect(screen.getByText('It happened.').closest('details')).not.toHaveAttribute('open')
  })
  it('says nothing when right', () => {
    renderWithProviders(<LessonFeedback correct answer="他走了" note={note} onContinue={vi.fn()} />)
    expect(screen.queryByText('Verb + 了')).not.toBeInTheDocument()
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

describe('LessonFeedback praise', () => {
  const show = (run: number, correct = true) =>
    renderWithProviders(
      <RunContext value={run}>
        <LessonFeedback correct={correct} answer="你好" onContinue={vi.fn()} />
      </RunContext>,
    )

  it.each([
    [4, '5 in a row!'],
    [9, '10 in a row!'],
  ])('after %i right answers, one more is praised', (run, text) => {
    show(run)
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveAccessibleDescription(expect.stringContaining(text))
  })

  it.each([0, 3, 5])('no praise between the marks (%i before)', (run) => {
    show(run)
    expect(screen.queryByText(/in a row!/)).not.toBeInTheDocument()
  })

  it('a wrong answer is never praised', () => {
    show(4, false)
    expect(screen.queryByText(/in a row!/)).not.toBeInTheDocument()
  })

  it('no praise outside lessons and reviews', () => {
    renderWithProviders(<LessonFeedback correct answer="你好" onContinue={vi.fn()} />)
    expect(screen.queryByText(/in a row!/)).not.toBeInTheDocument()
  })
})
