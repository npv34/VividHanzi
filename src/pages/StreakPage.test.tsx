import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../app/AppRoutes.tsx'
import { createEmptyProgress } from '../features/progress/progress.ts'
import { saveProgress } from '../features/progress/storage.ts'
import { memoryStorage } from '../test/memoryStorage.ts'
import { renderWithProviders } from '../test/renderWithProviders.tsx'

beforeEach(() => void vi.useFakeTimers({ now: new Date(2026, 11, 15, 12), toFake: ['Date'] }))
afterEach(() => void vi.useRealTimers())

function open(answers: Record<string, number>) {
  const storage = memoryStorage()
  saveProgress({ ...createEmptyProgress(), activity: Object.fromEntries(Object.entries(answers).map(([day, n]) => [day, { answers: n, correct: n }])) }, storage)
  renderWithProviders(<AppRoutes />, { path: '/streak', storage })
}
const stat = (name: string) => within(screen.getByText(name).closest('div')!)

describe('StreakPage', () => {
  it("shows today against the goal, the round and the streaks", () => {
    open({ '2026-12-14': 5, '2026-12-15': 12, '2026-10-01': 1, '2026-10-02': 1, '2026-10-03': 1 })
    expect(screen.getByRole('heading', { level: 1, name: 'Study streak' })).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Today: 12/20 answers' })).toHaveAttribute('aria-valuenow', '12')
    expect(screen.getByText('2/5')).toBeInTheDocument()
    expect(stat('In a row').getByText('2 days')).toBeInTheDocument()
    expect(stat('Longest').getByText('3 days')).toBeInTheDocument()
  })

  it('fills the arc past the goal but keeps the real number', () => {
    open({ '2026-12-15': 30 })
    expect(screen.getByRole('progressbar', { name: 'Today: 30/20 answers' })).toHaveAttribute('aria-valuenow', '20')
  })

  it('goes through the months from the first studied one to this one', async () => {
    const user = userEvent.setup()
    open({ '2026-11-03': 1, '2026-12-15': 1 })
    const table = () => screen.getByRole('table', { name: /2026/ })
    expect(table()).toHaveAccessibleName('December 2026')
    expect(within(table()).getByRole('cell', { name: '15, studied' })).toHaveAttribute('aria-current', 'date')
    expect(within(table()).getByRole('cell', { name: '14' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(table()).toHaveAccessibleName('November 2026')
    expect(within(table()).getByRole('cell', { name: '3, studied' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(table()).toHaveAccessibleName('December 2026')
  })

  it('works for a new learner', () => {
    open({})
    expect(screen.getByText('0/5')).toBeInTheDocument()
    expect(stat('In a row').getByText('0 days')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled()
  })

  it('a rest day keeps the streak, is marked in the calendar, and says when there is one again', () => {
    open({ '2026-12-12': 1, '2026-12-13': 1 })
    expect(stat('In a row').getByText('2 days')).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: '14, rest day' })).toBeInTheDocument()
    expect(screen.getByText('You rested on Dec 14, and your streak is still going. The next rest day is from Dec 21.')).toBeInTheDocument()
  })

  it('tells about the rest day before it is used', () => {
    open({ '2026-12-14': 1, '2026-12-15': 1 })
    expect(screen.getByText('You can miss one day in seven without losing your streak.')).toBeInTheDocument()
  })
})
