import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ButtonLink } from '../../../components/ui/ButtonLink.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { Chevron } from '../../../components/ui/LinkRow.tsx'
import { t } from '../../../i18n/index.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { useReviewToday } from '../useReviewToday.ts'

type ReviewCardProps = {
  title: string
  /** Shown with nothing learned yet; without it there is no card then. */
  empty?: ReactNode
  /** A row to the characters written wrong, if any. */
  withWritingMistakes?: boolean
}

/** What there is to review today, and the button that starts it. */
export function ReviewCard({ title, empty, withWritingMistakes = false }: ReviewCardProps) {
  const { hasLearned, due, questions, writingMistakes, focus } = useReviewToday()
  // 10 answers take about 5 minutes (see the daily goal)
  const minutes = useSettings().settings.dailyGoal / 2
  const canReview = hasLearned || questions > 0
  const miswritten = withWritingMistakes ? writingMistakes : 0
  if (!canReview && miswritten === 0 && !empty) return null
  const pending = due > 0 || questions > 0

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {canReview ? (
        <>
          <p>
            {[due > 0 && t('study.dueWords', { n: due }), questions > 0 && t('study.missedQuestions', { n: questions })].filter(Boolean).join(' · ') ||
              t('study.nothingDue')}
          </p>
          {focus.length > 0 && <p className="text-sm text-ink-muted">{t('today.focus', { points: focus.join(' · ') })}</p>}
          {/* Something to review: the daily session, as long as the daily goal; else a plain review for more */}
          <ButtonLink to={pending ? '/study/practice?focus=daily' : '/study/practice?focus=review'} variant={pending ? 'primary' : 'secondary'} className="w-full sm:w-auto sm:self-start">
            {pending ? t('daily.start', { minutes }) : t('study.reviewMore')}
          </ButtonLink>
        </>
      ) : (
        empty
      )}
      {miswritten > 0 && (
        <Link to="/study/practice?focus=writing-mistakes" className="-mx-2 -mb-2 flex min-h-11 items-center gap-3 rounded-xl px-2 hover:bg-accent-soft">
          <span className="flex-1 font-medium">
            {t('study.writingMistakes')} ({miswritten})
          </span>
          <Chevron />
        </Link>
      )}
    </Card>
  )
}
