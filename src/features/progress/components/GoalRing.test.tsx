import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { toDateKey } from '../../../lib/dates.ts'
import { memoryStorage } from '../../../test/memoryStorage.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { createEmptyProgress } from '../progress.ts'
import { saveProgress } from '../storage.ts'
import { GoalRing } from './GoalRing.tsx'

const now = new Date(2027, 0, 1, 12)
function show(answers: number) {
  const storage = memoryStorage()
  saveProgress({ ...createEmptyProgress(), activity: { [toDateKey(now)]: { answers, correct: answers } } }, storage)
  renderWithProviders(<GoalRing now={now} />, { storage })
}

describe('GoalRing', () => {
  it('shows the answers of today and how many are left', () => {
    show(18)
    expect(screen.getByRole('progressbar', { name: 'Daily goal: 18 of 20 answers' })).toHaveAttribute('aria-valuenow', '18')
    expect(screen.getByText('18/20')).toBeInTheDocument()
    expect(screen.getByText('2 more to reach it')).toBeInTheDocument()
  })

  it('past the goal, says the true count and keeps the ring within its maximum', () => {
    show(26)
    expect(screen.getByText('26/20')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '20')
    expect(screen.getByText('Goal reached for today. Nice work!')).toBeInTheDocument()
  })

  it('with nothing counted today, draws no arc', () => {
    show(0)
    expect(screen.getByText('0/20')).toBeInTheDocument()
    expect(screen.queryByTestId('goal-arc')).not.toBeInTheDocument()
  })
})
