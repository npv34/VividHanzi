import { useMemo } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../../../components/ui/Button.tsx'
import { ButtonLink } from '../../../components/ui/ButtonLink.tsx'
import { Loading } from '../../../components/ui/Loading.tsx'
import { t } from '../../../i18n/index.ts'
import { focusSkill } from '../../practice/adaptive.ts'
import { getWritingMistakeIds, hanziOfId } from '../../practice/writing.ts'
import { useDictionary, useDictionaryStore } from '../../dictionary/dictionaryContext.ts'
import { getStudyItem, type StudyItemId } from '../../dictionary/studyItem.ts'
import { isQuestionAvailable, weakPoints } from '../../lessons/questions.ts'
import { getMistakesToReview } from '../../progress/mistakes.ts'
import { useProgress } from '../../progress/progressContext.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { useCanSpeak } from '../../speech/useCanSpeak.ts'
import { useClassCourses } from '../../classes/useClassCourses.ts'
import { pickLocalized } from '../../content/localized.ts'
import { useCourseLocks } from '../courseLock.ts'
import { useCourseProgress } from '../courseProgressContext.ts'
import { lessonIdOf } from '../lessonParts.ts'
import { activeCourseSlug, continueLesson, placementChunks, withLegacyParts } from '../path.ts'
import { pickCourseAfterIntro } from '../useActiveCourse.ts'
import { usePublishedCourses } from '../usePublishedCourses.ts'

/** Minutes offered on day one and the daily goal (answers, ~30 s each) each stands for. */
const GOAL_MINUTES = [
  { minutes: 5, dailyGoal: 10 },
  { minutes: 10, dailyGoal: 20 },
  { minutes: 15, dailyGoal: 30 },
] as const

/** Weak points named on one line. */
const MAX_FOCUS = 2

/** The course part of Home "Today": day-one choices, or the lesson to continue, plus today's review. */
export function CourseToday({ dueCount, canReview }: { dueCount: number; canReview: boolean }) {
  const { isOpen } = useCourseLocks()
  const { courses: published, status } = usePublishedCourses()
  const courses = published.filter((c) => isOpen(c.slug))
  const { progress, startCourse } = useCourseProgress()
  const { settings, updateSettings } = useSettings()
  const { progress: learned } = useProgress()
  const wrong = getWritingMistakeIds(learned).length
  const speaks = useCanSpeak()
  const dictionary = useDictionary()
  const { hasText } = useDictionaryStore()
  const now = new Date()
  // Not the questions that were edited or removed since, or can't be heard here
  const mistakes = useMemo(
    () => {
      const mayHaveEntry = (id: StudyItemId) => getStudyItem(dictionary, id) !== undefined || !hasText(hanziOfId(id))
      return Object.fromEntries(Object.entries(learned.mistakes).filter(([key]) => isQuestionAvailable(key, { courses: published, canSpeak: speaks, mayHaveEntry })))
    },
    [learned.mistakes, published, speaks, dictionary, hasText],
  )
  // Sessions already lean towards this skill (see skillFactors): the line says so
  const skill = focusSkill(learned, settings.exerciseTypes)
  const focus = [
    ...weakPoints(mistakes, now).map(({ group, word }) => t(`today.weak.${group}`) + (word ? ` ${word}` : '')),
    ...(skill ? [t('today.focusSkill', { skill: t(`skills.${skill.skill}`), percent: Math.round(skill.accuracy * 100) })] : []),
  ].slice(0, MAX_FOCUS)
  const reviewable = dueCount > 0 || canReview || getMistakesToReview(mistakes, now).length > 0
  const navigate = useNavigate()
  const fromClasses = useClassCourses()
  const learnable = (c: (typeof courses)[number]) => !c.retired && c.course.chapters.some((ch) => ch.lessons.length > 0)
  const lowest = courses.find((c) => learnable(c) && !c.course.intro)
  // A beginner starts with the intro when there is one; placement stays with the lowest ordinary course
  const start = courses.find((c) => learnable(c) && c.course.intro) ?? lowest
  // Due words get counted; with none due, anything learned or a question to ask again still makes a quick review
  const review = (reviewable || wrong > 0) && (
    <>
      {reviewable && focus.length > 0 && <p className="basis-full text-sm text-ink-muted">{t('today.focus', { points: focus.join(' · ') })}</p>}
      {reviewable && (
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
  if (published.length === 0 && status !== 'ready') {
    return (
      <div className="mt-4 flex flex-col gap-4 border-t border-line pt-4">
        <Loading label={t('courses.loading')} shape="today" />
        {review}
      </div>
    )
  }
  // No course to learn: the due review is still Home's only way into practice
  if (courses.length === 0 || !start) return review && <div className="mt-4 border-t border-line pt-4">{review}</div>
  const dayOne = courses.every((c) => progress[c.slug] === undefined)
  if (dayOne) {
    const first = continueLesson(start.course, undefined)
    return (
      <div className="mt-4 flex flex-col items-start gap-3 border-t border-line pt-4">
        <h3 className="font-medium">{t('today.start')}</h3>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={() => {
              startCourse(start.slug)
              if (first) navigate(`/courses/${start.slug}/lessons/${lessonIdOf(first.id)}`)
            }}
          >
            {t('today.beginner')}
          </Button>
          {lowest && placementChunks(lowest.course).length > 0 && (
            <ButtonLink variant="secondary" to={`/courses/${lowest.slug}/placement`}>
              {t('courses.placement')}
            </ButtonLink>
          )}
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
  const afterIntro = active?.course.intro && !next ? pickCourseAfterIntro(progress, courses, fromClasses) : null
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4">
      {active && next ? null : afterIntro ? (
        <ButtonLink to={`/courses/${afterIntro.slug}`}>{t('today.enterCourse', { name: pickLocalized(afterIntro.course.title, settings.meaningLanguage) })}</ButtonLink>
      ) : (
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
