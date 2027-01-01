import { Card } from '../components/ui/Card.tsx'
import { PageHeader } from '../components/ui/PageHeader.tsx'
import { StatCard } from '../components/ui/StatCard.tsx'
import { CHALLENGE_DAYS, getChallenge } from '../features/progress/checkIn.ts'
import { ChallengeDays } from '../features/progress/components/ChallengeDays.tsx'
import { GoalArc } from '../features/progress/components/GoalArc.tsx'
import { MonthCalendar } from '../features/progress/components/MonthCalendar.tsx'
import { useProgress } from '../features/progress/progressContext.ts'
import { getCurrentStreak, getLastRest, getLongestStreak } from '../features/progress/streak.ts'
import { useSettings } from '../features/settings/settingsContext.ts'
import { formatDayMonth, t, tCount } from '../i18n/index.ts'
import { toDateKey } from '../lib/dates.ts'

/** The learner's days: today against the goal, the five-day round, the streaks and a month calendar. */
export function StreakPage() {
  const { activity } = useProgress().progress
  const { dailyGoal } = useSettings().settings
  const today = new Date()
  const { count, days } = getChallenge(activity, today)
  const rest = getLastRest(activity, today)
  const inDays = (n: number) => tCount(n, 'courses.streakOne', 'courses.streak')

  return (
    <>
      <PageHeader title={t('streak.title')} />
      <div className="mx-auto flex max-w-2xl flex-col gap-4 sm:gap-6">
        <Card>
          <GoalArc value={activity[toDateKey(today)]?.answers ?? 0} goal={dailyGoal} />
        </Card>
        <Card className="flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-semibold">{t('streak.challenge')}</h2>
            <p className="text-xl font-semibold text-accent-strong tabular-nums">
              {count}/{CHALLENGE_DAYS}
            </p>
          </div>
          <ChallengeDays days={days} />
        </Card>
        <dl className="grid grid-cols-2 gap-3">
          <StatCard label={t('streak.current')} value={inDays(getCurrentStreak(activity, today))} />
          <StatCard label={t('streak.longest')} value={inDays(getLongestStreak(activity))} />
        </dl>
        <p className="rounded-xl bg-gold-soft px-4 py-3">
          {rest ? t('streak.rested', { day: formatDayMonth(rest.day), again: formatDayMonth(rest.again) }) : t('streak.restAvailable')}
        </p>
        <Card>
          <MonthCalendar activity={activity} today={today} />
        </Card>
      </div>
    </>
  )
}
