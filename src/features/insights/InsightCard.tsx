import { ButtonLink } from '../../components/ui/ButtonLink.tsx'
import { Card } from '../../components/ui/Card.tsx'
import { Loading } from '../../components/ui/Loading.tsx'
import { t } from '../../i18n/index.ts'
import { useMyClasses } from '../classes/useMyClasses.ts'
import { useCourseLocks } from '../courses/courseLock.ts'
import { useCourseProgress } from '../courses/courseProgressContext.ts'
import { lessonIdOf } from '../courses/lessonParts.ts'
import { activeCourseSlug, continueLesson, withLegacyParts } from '../courses/path.ts'
import { usePublishedCourses } from '../courses/usePublishedCourses.ts'
import type { ActionCode } from './summary.ts'
import { useWeeklyInsight } from './useWeeklyInsight.ts'

const PRACTICE: Partial<Record<ActionCode, string>> = {
  quick_review: '/study/practice?focus=review',
  difficult: '/study/practice?focus=difficult',
  writing_mistakes: '/study/practice?focus=writing-mistakes',
}

/** Home: this week's AI note with buttons for the actions it picked. Its outline while one is being written, nothing when there is none. */
export function InsightCard() {
  const { insight, pending } = useWeeklyInsight()
  const inClass = useMyClasses().classes.some((c) => c.status === 'member')
  const { isOpen } = useCourseLocks()
  const courses = usePublishedCourses().courses.filter((c) => isOpen(c.slug))
  const { progress } = useCourseProgress()
  if (!insight) {
    return pending ? (
      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('insight.title')}</h2>
        <Loading label={t('insight.loading')} shape="note" />
      </Card>
    ) : null
  }

  const slug = activeCourseSlug(progress, courses.map((c) => c.slug))
  const active = courses.find((c) => c.slug === slug)
  const next = active && continueLesson(active.course, withLegacyParts(active.course, progress[active.slug]))
  const links = insight.actions.flatMap((code) => {
    const to = code === 'next_lesson' ? next && `/courses/${active.slug}/lessons/${lessonIdOf(next.id)}` : PRACTICE[code]
    return to ? [{ code, to }] : []
  })

  return (
    <Card>
      <h2 className="text-lg font-semibold">{t('insight.title')}</h2>
      <p className="mt-2 whitespace-pre-line">{insight.text}</p>
      {links.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {links.map(({ code, to }) => (
            <ButtonLink key={code} to={to} variant="secondary">
              {t(`insight.action.${code}`)}
            </ButtonLink>
          ))}
        </div>
      )}
      <p className="mt-3 text-sm text-ink-muted">{t(inClass ? 'insight.disclaimerClass' : 'insight.disclaimer')}</p>
    </Card>
  )
}
