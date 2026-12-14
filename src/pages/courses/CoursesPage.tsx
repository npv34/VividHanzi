import { Link } from 'react-router'
import { Card } from '../../components/ui/Card.tsx'
import { PageHeader } from '../../components/ui/PageHeader.tsx'
import { useClassCourses } from '../../features/classes/useClassCourses.ts'
import type { CourseContent } from '../../features/content/course.ts'
import { pickLocalized } from '../../features/content/localized.ts'
import { courseProgress } from '../../features/courses/coursePath.ts'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { withLegacyParts } from '../../features/courses/path.ts'
import { usePublishedCourses } from '../../features/courses/usePublishedCourses.ts'
import { useSettings } from '../../features/settings/settingsContext.ts'
import { t } from '../../i18n/index.ts'

/** The published courses, by level; the learner's class courses first. */
export function CoursesPage() {
  const { courses: all, status } = usePublishedCourses()
  const courses = all.filter((c) => !c.retired)
  const fromClasses = useClassCourses()
  const others = courses.filter((c) => !fromClasses.some((k) => k.slug === c.slug))
  return (
    <>
      <PageHeader title={t('nav.courses')} description={t('courses.description')} />
      <div className="flex flex-col gap-4 sm:gap-6">
        {courses.length === 0 && (
          <p role={status === 'ready' ? undefined : 'status'} className="text-ink-muted">
            {status === 'ready' ? t('courses.empty') : t('courses.loading')}
          </p>
        )}
        {fromClasses.length > 0 && (
          <>
            <h2 className="text-xl font-semibold">{t('courses.classCourses')}</h2>
            {fromClasses.map(({ slug, course, classNames }) => (
              <CourseCard key={slug} slug={slug} course={course} classNames={classNames} nested />
            ))}
            {others.length > 0 && <h2 className="text-xl font-semibold">{t('courses.allCourses')}</h2>}
          </>
        )}
        {others.map(({ slug, course }) => (
          <CourseCard key={slug} slug={slug} course={course} nested={fromClasses.length > 0} />
        ))}
      </div>
    </>
  )
}

/** `nested`: under a section heading, so the title is one level down. */
function CourseCard({ slug, course, classNames, nested = false }: { slug: string; course: CourseContent; classNames?: string[]; nested?: boolean }) {
  const Heading = nested ? 'h3' : 'h2'
  const { progress } = useCourseProgress()
  const { settings } = useSettings()
  const language = settings.meaningLanguage
  const { done, total } = courseProgress(course, withLegacyParts(course, progress[slug]))
  return (
    <Card className="relative flex flex-col gap-2 hover:border-accent">
      <Heading className="text-lg font-semibold">
        {/* after:inset-0 stretches the link over the whole card */}
        <Link to={`/courses/${slug}`} className="after:absolute after:inset-0 after:rounded-[inherit] hover:underline">
          {pickLocalized(course.title, language)}
        </Link>
      </Heading>
      {classNames && <p className="text-sm font-medium text-accent-strong">{t('courses.fromClass', { names: classNames.join(', ') })}</p>}
      {course.level !== null && <p className="text-sm text-ink-muted">{t('courses.level', { level: course.level })}</p>}
      <p>{pickLocalized(course.description, language)}</p>
      <p className="text-sm text-ink-muted">{t('courses.lessonsDone', { done, total })}</p>
    </Card>
  )
}
