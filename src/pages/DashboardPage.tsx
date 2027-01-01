import { Link } from 'react-router'
import { Card } from '../components/ui/Card.tsx'
import { PageHeader } from '../components/ui/PageHeader.tsx'
import { DailyQuests } from '../features/achievements/components/DailyQuests.tsx'
import { SignInNudge } from '../features/account/components/SignInNudge.tsx'
import { useMyClasses } from '../features/classes/useMyClasses.ts'
import { ContinueCard } from '../features/courses/components/ContinueCard.tsx'
import { StreakChip } from '../features/courses/components/StreakChip.tsx'
import { CourseToday } from '../features/courses/components/CourseToday.tsx'
import { ReviewCard } from '../features/courses/components/ReviewCard.tsx'
import { GoalCard } from '../features/progress/components/GoalCard.tsx'
import { useProgress } from '../features/progress/progressContext.ts'
import { getCurrentStreak, getLongestStreak } from '../features/progress/streak.ts'
import { InsightCard } from '../features/insights/InsightCard.tsx'
import { TodaysWord } from '../features/todaysWord/TodaysWord.tsx'
import { t } from '../i18n/index.ts'
import { useLanguagePack } from '../languages/LanguagePackContext.ts'
import { languageName, otherLanguage, useStudyLanguage } from '../languages/studyLanguage.ts'
import { SwitchLanguageButton } from '../languages/SwitchLanguageButton.tsx'

/** Home: what to do today, one task per card. Statistics live in Profile, sets and exercise types in Study. */
export function DashboardPage() {
  const { progress } = useProgress()
  const { features } = useLanguagePack()
  const { code, offered } = useStudyLanguage()
  // Also when the language studied has no course left: the way out must stay
  const canSwitch = offered.includes(otherLanguage(code))
  const now = new Date()
  const hasInvite = useMyClasses().classes.some((c) => c.status === 'invited' && !c.archived)
  const streak = getCurrentStreak(progress.activity, now)
  // Also after a lost streak: it is the way to the streak page
  const hasStudied = getLongestStreak(progress.activity) > 0

  return (
    <>
      <PageHeader
        title={t('nav.dashboard')}
        inlineActions
        actions={
          <div className="flex items-center gap-2 whitespace-nowrap">
            {canSwitch && (
              <SwitchLanguageButton className="px-3 text-sm">{t('studyLanguage.studying', { language: languageName(code) })}</SwitchLanguageButton>
            )}
            {hasStudied && <StreakChip days={streak} />}
          </div>
        }
      />

      <div className="flex flex-col gap-4 sm:gap-6">
        {hasInvite && (
          <Link to="/profile" className="text-accent-strong underline underline-offset-2">
            {t('classes.inviteBanner')}
          </Link>
        )}

        {canSwitch && !offered.includes(code) && (
          <Card>
            <p>{t('studyLanguage.noCourses', { language: languageName(code) })}</p>
          </Card>
        )}
        <ContinueCard />
        <CourseToday />
        <ReviewCard title={t('today.reviewTitle')} withWritingMistakes />
        <GoalCard now={now} />
        <DailyQuests now={now} links className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-6" />
        <SignInNudge />
        <InsightCard />
        {features.has('todaysWord') && <TodaysWord now={now} />}
      </div>
    </>
  )
}
