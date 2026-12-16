import { useEffect, useState, type ReactNode } from 'react'
import { useParams } from 'react-router'
import type { CourseContent } from '../../features/content/course.ts'
import { pickLocalized } from '../../features/content/localized.ts'
import { LockedCourse } from '../../features/courses/components/LockedCourse.tsx'
import { useCourseLocks } from '../../features/courses/courseLock.ts'
import { usePublishedCourses } from '../../features/courses/usePublishedCourses.ts'
import { useSettings } from '../../features/settings/settingsContext.ts'
import { t, type MessageKey } from '../../i18n/index.ts'
import { NotFoundPage } from '../NotFoundPage.tsx'

/** How long to wait for what the learner has done or was given, before opening anyway. */
const WAIT_MS = 10_000

/** Renders `children` for the course in the URL; locked, loading or not found otherwise. Once shown they stay: a lock never interrupts a lesson. */
export function CourseGate({ children, loadingKey = 'lesson.loading' }: { children: (slug: string, course: CourseContent) => ReactNode; loadingKey?: MessageKey }) {
  const { courseSlug = '' } = useParams()
  const { courses, status } = usePublishedCourses()
  const { lockOf, isLoading } = useCourseLocks()
  const { meaningLanguage } = useSettings().settings
  const course = courses.find((c) => c.slug === courseSlug)?.course
  const first = lockOf(courseSlug)
  const waiting = isLoading(courseSlug)
  const [openedSlug, setOpenedSlug] = useState<string | null>(null)
  const open = openedSlug === courseSlug || (!first && !waiting)
  if (course && open && openedSlug !== courseSlug) setOpenedSlug(courseSlug)
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setOpenedSlug(courseSlug), WAIT_MS)
    return () => clearTimeout(timer)
  }, [waiting, courseSlug])
  if (course && open) return children(courseSlug, course)
  if (course && first) {
    const title = pickLocalized(course.title, meaningLanguage)
    return (
      <div className="flex flex-col gap-4">
        <title>{`${title} · ${t('app.name')}`}</title>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <LockedCourse first={first} />
      </div>
    )
  }
  if (status !== 'ready' || waiting) {
    return (
      <p role="status" className="text-ink-muted">
        {t(loadingKey)}
      </p>
    )
  }
  return <NotFoundPage />
}
