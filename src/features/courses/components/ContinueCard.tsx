import { Link } from 'react-router'
import { ButtonLink } from '../../../components/ui/ButtonLink.tsx'
import { t, tCount } from '../../../i18n/index.ts'
import { pickLocalized } from '../../content/localized.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { courseProgress, groupParts, partName, requiredParts } from '../coursePath.ts'
import { lessonIdOf } from '../lessonParts.ts'
import { isStarted } from '../path.ts'
import { useNextPart } from '../useNextPart.ts'

/** Home's first card: the lesson to pick up in the course studied last. Nothing before any progress. */
export function ContinueCard() {
  const { settings } = useSettings()
  const language = settings.meaningLanguage
  const found = useNextPart()
  if (!found) return null
  const { active, state, next, to } = found

  const group = active.course.chapters.flatMap(groupParts).find((g) => g.parts.some((p) => p.id === next.id))!
  const { done, total } = courseProgress(active.course, state)
  const started = isStarted(state)
  return (
    <section className="rounded-2xl bg-accent p-4 text-on-accent shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide opacity-90">
            {active.classNames
              ? t('today.classCourse', { name: active.classNames[0] ?? '' })
              : started
                ? t('today.continueCourse', { course: pickLocalized(active.course.title, language) })
                : pickLocalized(active.course.title, language)}
          </p>
          <h2 className="mt-1 text-2xl font-semibold">{pickLocalized(group.title, language)}</h2>
          <p className="text-sm opacity-90">
            {`${partName(next, language)} · ${tCount(requiredParts(group).length, 'lessonOverview.progressOne', 'lessonOverview.progress', { done: requiredParts(group).filter((p) => state?.lessons[p.id]).length, total: requiredParts(group).length })}`}
          </p>
        </div>
      </div>
      <div
        role="progressbar"
        aria-label={t('courses.progressLabel')}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="mt-4 h-2 overflow-hidden rounded-full bg-on-accent/30"
      >
        <div className="h-full rounded-full bg-on-accent" style={{ width: `${total > 0 ? Math.round((done / total) * 100) : 0}%` }} />
      </div>
      <ButtonLink to={to} variant="secondary" className="mt-4 w-full">
        {t(started ? 'courses.continue' : 'courses.begin')}
      </ButtonLink>
      <Link to={`/courses/${active.slug}/lessons/${lessonIdOf(next.id)}`} className="mt-2 flex min-h-11 items-center justify-center text-center underline underline-offset-2">
        {t('today.lessonOverview')}
      </Link>
    </section>
  )
}
