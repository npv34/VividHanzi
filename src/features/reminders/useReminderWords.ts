import { toDateKey, type DateKey } from '../../lib/dates.ts'
import { t, tCount } from '../../i18n/index.ts'
import { useProgress } from '../progress/progressContext.ts'
import { getCurrentStreak, getStreakEnd } from '../progress/streak.ts'
import type { ReminderWords } from './reminders.ts'

/** What the next reminder says, and the last day studied. */
export function useReminderWords(): { words: ReminderWords; studiedOn: DateKey | null } {
  const { activity } = useProgress().progress
  const today = new Date()
  const studiedOn = Object.keys(activity).filter((day) => activity[day]!.answers > 0 && day <= toDateKey(today)).toSorted().at(-1) ?? null
  const streak = getCurrentStreak(activity, today)
  return {
    studiedOn,
    words: {
      aliveUntil: getStreakEnd(activity, today),
      title: t('app.name'),
      streakText: streak > 0 ? tCount(streak, 'reminder.textStreakOne', 'reminder.textStreak') : t('reminder.text'),
      generalText: t('reminder.text'),
      studiedText: t('reminder.textStudied'),
    },
  }
}
