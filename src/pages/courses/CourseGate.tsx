import { useEffect, useState, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { ButtonLink } from '../../components/ui/ButtonLink.tsx'
import { Loading } from '../../components/ui/Loading.tsx'
import { courseLanguage, type CourseContent } from '../../features/content/course.ts'
import { OtherLanguageNotice } from '../../languages/OtherLanguageNotice.tsx'
import { useStudyLanguage } from '../../languages/studyLanguage.ts'
import { pickLocalized } from '../../features/content/localized.ts'
import { LockedCourse } from '../../features/courses/components/LockedCourse.tsx'
import { useCourseLocks } from '../../features/courses/courseLock.ts'
import { placementChunks } from '../../features/courses/path.ts'
import { usePublishedCourses } from '../../features/courses/usePublishedCourses.ts'
import { useSettings } from '../../features/settings/settingsContext.ts'
import { t } from '../../i18n/index.ts'
import { NotFoundPage } from '../NotFoundPage.tsx'

/** How long to wait for what the learner has done or was given, before opening anyway. */
const WAIT_MS = 10_000

/** Renders `children` for the course in the URL; locked, loading or not found otherwise. Once shown they stay: a lock never interrupts a lesson. */
export function CourseGate({ children, loading = <Loading label={t('lesson.loading')} shape="lesson" />, evenLocked = false }: { /** The placement test: it is how someone who knows the basics opens a locked course. */ evenLocked?: boolean; children: (slug: string, course: CourseContent) => ReactNode; loading?: ReactNode }) {
  const { courseSlug = '' } = useParams()
  const { courses, status } = usePublishedCourses({ anyLanguage: true })
  const { lockOf, isLoading } = useCourseLocks()
  const { meaningLanguage } = useSettings().settings
  const entry = courses.find((c) => c.slug === courseSlug)
  const course = entry?.course
  const first = lockOf(courseSlug)
  const waiting = isLoading(courseSlug)
  const [openedSlug, setOpenedSlug] = useState<string | null>(null)
  // A course of the other language, opened by link: the learner says whether to switch. A retired one only shows itself
  const { code } = useStudyLanguage()
  const otherLanguage = course !== undefined && !entry!.retired && courseLanguage(course) !== code
  const open = openedSlug === courseSlug || (!otherLanguage && (evenLocked || (!first && !waiting)))
  if (course && open && openedSlug !== courseSlug) setOpenedSlug(courseSlug)
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setOpenedSlug(courseSlug), WAIT_MS)
    return () => clearTimeout(timer)
  }, [waiting, courseSlug])
  if (course && open) return children(courseSlug, course)
  if (otherLanguage) return <OtherLanguageNotice kind="course" />
  if (course && first) {
    const title = pickLocalized(course.title, meaningLanguage)
    return (
      <div className="flex flex-col gap-4">
        <title>{`${title} · ${t('app.name')}`}</title>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <LockedCourse first={first} />
        {!course.intro && placementChunks(course).length > 0 && (
          <ButtonLink variant="secondary" to={`/courses/${courseSlug}/placement`} className="self-start">
            {t('courses.placement')}
          </ButtonLink>
        )}
      </div>
    )
  }
  if (status !== 'ready' || waiting) {
    return loading
  }
  return <NotFoundPage />
}
