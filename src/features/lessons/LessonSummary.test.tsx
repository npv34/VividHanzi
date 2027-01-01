import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import type { StudyItem } from '../dictionary/studyItem.ts'
import { LessonSummary } from './LessonSummary.tsx'
import { playSound } from '../sounds/sounds.ts'

vi.mock('../sounds/sounds.ts', () => ({ playSound: vi.fn() }))

const hard: StudyItem = { kind: 'word', entry: { id: 'x', hanzi: '学校', pinyin: 'xué xiào', meanings: { en: ['school'] }, hskLevel: 1 } as never }

describe('LessonSummary', () => {
  it('passed with onNext: stat tiles, hard words, primary next and secondary back', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    const onExit = vi.fn()
    renderWithProviders(<LessonSummary score={0.9} newWords={5} missed={[hard]} onRetry={vi.fn()} onExit={onExit} onNext={onNext} />)
    expect(screen.getByRole('heading', { name: 'Lesson complete' })).toBeInTheDocument()
    expect(screen.getByText('90%')).toBeInTheDocument()
    expect(screen.getByText('New words').parentElement).toHaveTextContent('5')
    expect(within(screen.getByText('Day streak').parentElement!).getByText('0')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'To review' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next part' }))
    expect(onNext).toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Back to course' }))
    expect(onExit).toHaveBeenCalled()
  })

  it('not passed: its words are not called new, since they were not added', () => {
    renderWithProviders(<LessonSummary score={0.5} newWords={5} missed={[]} onRetry={vi.fn()} onExit={vi.fn()} />)
    expect(screen.getByText('Words in this part').parentElement).toHaveTextContent('5')
    expect(screen.queryByText('New words')).not.toBeInTheDocument()
  })

  it('passed without onNext: only back to course', () => {
    renderWithProviders(<LessonSummary score={1} newWords={2} missed={[]} onRetry={vi.fn()} onExit={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Next part' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Back to course' })).toBeInTheDocument()
  })

  it('failed: retry and back', () => {
    renderWithProviders(<LessonSummary score={0.5} newWords={2} missed={[]} onRetry={vi.fn()} onExit={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Redo lesson' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back to course' })).toBeInTheDocument()
  })

  it('`passed` overrides the score rule, and the score still shows', () => {
    renderWithProviders(<LessonSummary score={0.5} passed newWords={0} missed={[]} onRetry={vi.fn()} onExit={vi.fn()} onNext={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Lesson complete' })).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next part' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Redo lesson' })).not.toBeInTheDocument()
  })

  it('lists the missed questions with their answers, and no words tile for a part that teaches none', () => {
    renderWithProviders(<LessonSummary score={0.5} newWords={0} missed={[]} missedQuestions={[{ kind: 'comprehension', prompt: 'Ai chào trước?', answer: 'Lý' }]} onRetry={vi.fn()} onExit={vi.fn()} />)
    expect(screen.getByText('Ai chào trước?')).toBeInTheDocument()
    expect(screen.getByText('Lý')).toBeInTheDocument()
    expect(screen.queryByText('New words')).not.toBeInTheDocument()
  })

  it('plays the finish sound once when shown', () => {
    vi.mocked(playSound).mockClear()
    renderWithProviders(<LessonSummary score={1} newWords={0} missed={[]} onRetry={vi.fn()} onExit={vi.fn()} />)
    expect(playSound).toHaveBeenCalledExactlyOnceWith('finish')
  })

  it('a passed part is celebrated; one not passed is not, and both show the daily goal', () => {
    const { unmount } = renderWithProviders(<LessonSummary score={1} newWords={0} missed={[]} onRetry={vi.fn()} onExit={vi.fn()} />)
    expect(screen.getByTestId('confetti')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByRole('progressbar', { name: /^Daily goal/ })).toBeInTheDocument()
    unmount()
    renderWithProviders(<LessonSummary score={0.5} newWords={0} missed={[]} onRetry={vi.fn()} onExit={vi.fn()} />)
    expect(screen.queryByTestId('confetti')).not.toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: /^Daily goal/ })).toBeInTheDocument()
  })
})
