import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { toDateKey } from '../../../lib/dates.ts'
import { saveCourseProgress } from '../../courses/progress.ts'
import { createEmptyProgress } from '../../progress/progress.ts'
import { saveProgress } from '../../progress/storage.ts'
import { memoryStorage } from '../../../test/memoryStorage.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { Badges } from './Badges.tsx'
import { DailyQuests } from './DailyQuests.tsx'
import { SessionGains } from './SessionGains.tsx'

const now = new Date()
function storage(correct: number) {
  const saved = memoryStorage()
  saveProgress({ ...createEmptyProgress(), activity: correct > 0 ? { [toDateKey(now)]: { answers: correct, correct } } : {} }, saved)
  saveCourseProgress({ k: { lessons: { a: { status: 'done', at: now.toISOString(), score: 1 } } } }, saved)
  return saved
}
beforeEach(() => localStorage.clear())

describe('DailyQuests', () => {
  it('shows how far each is, and leads to where it is done', () => {
    renderWithProviders(<DailyQuests now={now} links />, { storage: storage(6) })
    const link = screen.getByRole('link', { name: /Answer 15 questions right/ })
    expect(link).toHaveAttribute('href', '/study/practice?focus=daily')
    expect(within(link).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '6')
    expect(screen.getByText('0/1 done')).toBeInTheDocument()
  })
  it('a finished one is ticked and leads nowhere', () => {
    renderWithProviders(<DailyQuests now={now} links />, { storage: storage(40) })
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText("All of today's quests done!")).toBeInTheDocument()
  })
  it('is not there before the first answer', () => {
    renderWithProviders(<DailyQuests now={now} />, { storage: storage(0) })
    expect(screen.queryByText("Today's quests")).not.toBeInTheDocument()
  })
})

describe('badges', () => {
  it('a new one is shown at the end of the session that earned it, once', () => {
    const first = renderWithProviders(<SessionGains now={now} />, { storage: storage(120) })
    const earned = screen.getByRole('region', { name: 'New badges!' })
    expect(within(earned).getByText('100 answers')).toBeInTheDocument()
    expect(within(earned).getByText('1 lesson part done')).toBeInTheDocument()
    first.unmount()
    const second = renderWithProviders(<SessionGains now={now} />, { storage: storage(130) })
    expect(screen.queryByText(/New badge/)).not.toBeInTheDocument()
    second.unmount()
    renderWithProviders(<SessionGains now={now} />, { storage: storage(500) })
    expect(screen.getByRole('region', { name: 'New badge!' })).toHaveTextContent('500 answers')
  })
  it('the list shows those to come too; the alphabet only to those learning Korean', () => {
    renderWithProviders(<Badges />, { storage: storage(120) })
    expect(screen.getByText('3 days in a row')).toBeInTheDocument()
    expect(screen.getByText('Next level: 120/500')).toBeInTheDocument()
    expect(screen.queryByText(/Hangul/)).not.toBeInTheDocument()
  })
})
