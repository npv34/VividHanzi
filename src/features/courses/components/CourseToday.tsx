import { Link, useNavigate } from 'react-router'
import { HANGUL_PROGRESS } from '../../hangul/groups.ts'
import { Button } from '../../../components/ui/Button.tsx'
import { ButtonLink } from '../../../components/ui/ButtonLink.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { Loading } from '../../../components/ui/Loading.tsx'
import { t } from '../../../i18n/index.ts'
import { useLanguagePack } from '../../../languages/LanguagePackContext.ts'
import { languageName } from '../../../languages/studyLanguage.ts'
import { useClassCourses } from '../../classes/useClassCourses.ts'
import { pickLocalized } from '../../content/localized.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { groupParts } from '../coursePath.ts'
import { useCourseLocks } from '../courseLock.ts'
import { useCourseProgress } from '../courseProgressContext.ts'
import { continueLesson, placementChunks, withLegacyParts } from '../path.ts'
import { pickCourseAfterIntro, useActiveCourse } from '../useActiveCourse.ts'
import { usePublishedCourses } from '../usePublishedCourses.ts'

/** Home's course card when there is no lesson to continue (that one is ContinueCard's): the first lesson on day one, or where to go once finished. */
export function CourseToday() {
  const { isOpen } = useCourseLocks()
  const { courses: published, status } = usePublishedCourses()
  const courses = published.filter((c) => isOpen(c.slug))
  const { progress, startCourse } = useCourseProgress()
  const language = useSettings().settings.meaningLanguage
  const studied = languageName(useLanguagePack().code)
  const navigate = useNavigate()
  const fromClasses = useClassCourses()
  const active = useActiveCourse(courses, { fallbackToFirst: false })

  if (published.length === 0 && status !== 'ready') {
    return (
      <Card>
        <Loading label={t('courses.loading')} shape="today" />
      </Card>
    )
  }
  const learnable = (c: (typeof courses)[number]) => !c.retired && c.course.chapters.some((ch) => ch.lessons.length > 0)
  const lowest = courses.find((c) => learnable(c) && !c.course.intro)
  // A locked course too: the placement test is how someone who knows the basics opens it
  const placement = published.find((c) => learnable(c) && !c.course.intro)
  // A beginner starts with the intro when there is one
  const start = courses.find((c) => learnable(c) && c.course.intro) ?? lowest
  if (!start) return null
  const next = active && continueLesson(active.course, withLegacyParts(active.course, progress[active.slug], progress[HANGUL_PROGRESS]))
  if (next) return null

  if (!active) {
    const first = continueLesson(start.course, undefined)
    const lesson = first && start.course.chapters.flatMap(groupParts).find((group) => group.parts.some((part) => part.id === first.id))
    return (
      <section className="rounded-2xl bg-accent p-4 text-on-accent shadow-sm sm:p-6">
        <h2 className="text-2xl font-semibold">{t('today.start', { language: studied })}</h2>
        {lesson && <p className="mt-1">{t('today.firstLesson', { lesson: pickLocalized(lesson.title, language) })}</p>}
        <Button
          variant="secondary"
          className="mt-4 w-full"
          onClick={() => {
            startCourse(start.slug)
            if (first) navigate(`/courses/${start.slug}/lessons/${first.id}`)
          }}
        >
          {t('today.beginner')}
        </Button>
        {placement && placementChunks(placement.course).length > 0 && (
          <Link to={`/courses/${placement.slug}/placement`} className="mt-2 flex min-h-11 items-center justify-center text-center underline underline-offset-2">
            {t('today.placement', { language: studied })}
          </Link>
        )}
      </section>
    )
  }

  const afterIntro = active.course.intro ? pickCourseAfterIntro(progress, courses, fromClasses) : null
  if (afterIntro) {
    return (
      <section className="rounded-2xl bg-accent p-4 text-on-accent shadow-sm sm:p-6">
        <p>{t('today.introDone')}</p>
        <h2 className="mt-1 text-2xl font-semibold">{pickLocalized(afterIntro.course.title, language)}</h2>
        <ButtonLink to={`/courses/${afterIntro.slug}`} variant="secondary" className="mt-4 w-full">
          {t('today.enterCourse', { name: pickLocalized(afterIntro.course.title, language) })}
        </ButtonLink>
      </section>
    )
  }
  return (
    <Card className="flex flex-col items-start gap-3">
      <p>{t('courses.finished')}</p>
      <ButtonLink variant="secondary" to="/courses" className="w-full sm:w-auto">
        {t('nav.courses')}
      </ButtonLink>
    </Card>
  )
}
