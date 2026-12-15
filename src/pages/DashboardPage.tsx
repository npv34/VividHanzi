import { Link } from 'react-router'
import { Card } from '../components/ui/Card.tsx'
import { PageHeader } from '../components/ui/PageHeader.tsx'
import { hskWordItems } from '../features/dictionary/hskDictionary.ts'
import { useMyClasses } from '../features/classes/useMyClasses.ts'
import { ContinueCard } from '../features/courses/components/ContinueCard.tsx'
import { StreakChip } from '../features/courses/components/StreakChip.tsx'
import { CourseToday } from '../features/courses/components/CourseToday.tsx'
import { DailyGoal } from '../features/progress/components/DailyGoal.tsx'
import { useProgress } from '../features/progress/progressContext.ts'
import { summarizeItems } from '../features/progress/stats.ts'
import { getCurrentStreak, getLongestStreak } from '../features/progress/streak.ts'
import { InsightCard } from '../features/insights/InsightCard.tsx'
import { TodaysWord } from '../features/todaysWord/TodaysWord.tsx'
import { t } from '../i18n/index.ts'

/** Home: only what to do today. Statistics live in Profile, sets and exercise types in Study. */
export function DashboardPage() {
  const { progress } = useProgress()
  const now = new Date()
  const due = summarizeItems(hskWordItems, progress, now).due
  const hasInvite = useMyClasses().classes.some((c) => c.status === 'invited' && !c.archived)
  const streak = getCurrentStreak(progress.activity, now)
  // Also after a lost streak: it is the way to the streak page
  const hasStudied = getLongestStreak(progress.activity) > 0

  return (
    <>
      <PageHeader title={t('nav.dashboard')} actions={hasStudied && <StreakChip days={streak} />} />

      <div className="flex flex-col gap-4 sm:gap-6">
        {hasInvite && (
          <Link to="/profile" className="text-accent-strong underline underline-offset-2">
            {t('classes.inviteBanner')}
          </Link>
        )}

        <ContinueCard />

        <Card>
          <h2 className="text-lg font-semibold">{t('dashboard.today')}</h2>
          <CourseToday dueCount={due} canReview={Object.keys(progress.items).length > 0} />
          <div className="mt-4 border-t border-line pt-4">
            <DailyGoal now={now} />
          </div>
        </Card>

        <InsightCard />

        <TodaysWord now={now} />
      </div>
    </>
  )
}
