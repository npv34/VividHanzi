import { useNavigate } from 'react-router'
import { Button } from '../../../components/ui/Button.tsx'
import { ButtonLink } from '../../../components/ui/ButtonLink.tsx'
import { t } from '../../../i18n/index.ts'
import { focusSkill } from '../../practice/adaptive.ts'
import { getWritingMistakeIds } from '../../practice/writing.ts'
import { useProgress } from '../../progress/progressContext.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { useCourseProgress } from '../courseProgressContext.ts'
import { lessonIdOf } from '../lessonParts.ts'
import { activeCourseSlug, continueLesson, withLegacyParts } from '../path.ts'
import { usePublishedCourses } from '../usePublishedCourses.ts'

/** Minutes offered on day one and the daily goal (answers, ~30 s each) each stands for. */
const GOAL_MINUTES = [
  { minutes: 5, dailyGoal: 10 },
  { minutes: 10, dailyGoal: 20 },
  { minutes: 15, dailyGoal: 30 },
] as const

/** The course part of Home "Today": day-one choices, or the lesson to continue, plus today's review. */
export function CourseToday({ dueCount, canReview }: { dueCount: number; canReview: boolean }) {
  const { courses } = usePublishedCourses()
  const { progress, startCourse } = useCourseProgress()
  const { settings, updateSettings } = useSettings()
  const { progress: learned } = useProgress()
  const wrong = getWritingMistakeIds(learned).length
  // Sessions already lean towards this skill (see skillFactors): the line says so
  const focus = focusSkill(learned, settings.exerciseTypes)
  const navigate = useNavigate()
  const lowest = courses.find((c) => !c.retired && c.course.chapters.some((ch) => ch.lessons.length > 0))
  // Due words get counted; with none due, anything learned still makes a quick review
  const review = (dueCount > 0 || canReview || wrong > 0) && (
    <>
      {(dueCount > 0 || canReview) && focus && (
        <p className="basis-full text-sm text-ink-muted">
          {t('today.focus', { skill: t(`skills.${focus.skill}`), percent: Math.round(focus.accuracy * 100) })}
        </p>
      )}
      {(dueCount > 0 || canReview) && (
        <ButtonLink variant="secondary" to="/study/practice?focus=review">
          {dueCount > 0 ? t('today.review', { count: dueCount }) : t('today.quickReview')}
        </ButtonLink>
      )}
      {wrong > 0 && (
        <ButtonLink variant="secondary" to="/study/practice?focus=writing-mistakes">
          {t('today.writingMistakes', { n: wrong })}
        </ButtonLink>
      )}
    </>
  )
  // No course to learn: the due review is still Home's only way into practice
  if (courses.length === 0 || !lowest) return review && <div className="mt-4 border-t border-line pt-4">{review}</div>
  const dayOne = courses.every((c) => progress[c.slug] === undefined)
  if (dayOne) {
    const first = continueLesson(lowest.course, undefined)
    return (
      <div className="mt-4 flex flex-col items-start gap-3 border-t border-line pt-4">
        <h3 className="font-medium">{t('today.start')}</h3>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={() => {
              startCourse(lowest.slug)
              if (first) navigate(`/courses/${lowest.slug}/lessons/${lessonIdOf(first.id)}`)
            }}
          >
            {t('today.beginner')}
          </Button>
          <ButtonLink variant="secondary" to={`/courses/${lowest.slug}/placement`}>
            {t('courses.placement')}
          </ButtonLink>
        </div>
        <div className="flex flex-wrap gap-2">
          {GOAL_MINUTES.map(({ minutes, dailyGoal }) => (
            <Button
              key={minutes}
              variant={settings.dailyGoal === dailyGoal ? 'primary' : 'secondary'}
              aria-pressed={settings.dailyGoal === dailyGoal}
              onClick={() => updateSettings({ dailyGoal })}
            >
              {t('today.goalMinutes', { minutes })}
            </Button>
          ))}
        </div>
        {review && <div className="flex flex-wrap items-center gap-3">{review}</div>}
      </div>
    )
  }

  const slug = activeCourseSlug(progress, courses.map((c) => c.slug))
  const active = courses.find((c) => c.slug === slug)
  const next = active && continueLesson(active.course, withLegacyParts(active.course, progress[active.slug]))
  // the lesson to continue is ContinueCard's job; only the finished state and the review live here
  if (active && next && !review) return null
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4">
      {active && next ? null : (
        <>
          <p>{t('courses.finished')}</p>
          <ButtonLink variant="secondary" to="/courses">
            {t('nav.courses')}
          </ButtonLink>
        </>
      )}
      {review}
    </div>
  )
}
