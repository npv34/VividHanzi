import { useNavigate, useParams } from 'react-router'
import { pickLocalized } from '../../features/content/localized.ts'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { courseLessons, nextPart } from '../../features/courses/path.ts'
import { usePublishedCourses } from '../../features/courses/usePublishedCourses.ts'
import { LessonPlayer } from '../../features/lessons/LessonPlayer.tsx'
import { useSettings } from '../../features/settings/settingsContext.ts'
import { t } from '../../i18n/index.ts'
import { NotFoundPage } from '../NotFoundPage.tsx'

/** A lesson of a published course (retired courses still open). */
export function LessonPage() {
  const { courseSlug = '', lessonId = '' } = useParams()
  const navigate = useNavigate()
  const { courses, status } = usePublishedCourses()
  const { meaningLanguage } = useSettings().settings
  const { progress } = useCourseProgress()
  const course = courses.find((c) => c.slug === courseSlug)?.course
  const lesson = course && courseLessons(course).find((l) => l.id === lessonId)
  if (!lesson) {
    if (status !== 'ready') {
      return (
        <p role="status" className="text-ink-muted">
          {t('lesson.loading')}
        </p>
      )
    }
    return <NotFoundPage />
  }
  // key: another lesson is a new session
  // Task 3 replaces this with the lesson page; a finished lesson goes to the first part of the next one
  const after = nextPart(course, progress[courseSlug], lesson.id)
  const next = after && ('part' in after ? after.part : after.group.parts[0])
  return (
    <>
      <title>{`${pickLocalized(lesson.title, meaningLanguage)} · ${t('app.name')}`}</title>
      <LessonPlayer
        key={`${courseSlug}/${lesson.id}`}
        lesson={lesson}
        courseSlug={courseSlug}
        persist
        onExit={() => navigate(`/courses/${courseSlug}`)}
        onNext={next && (() => navigate(`/courses/${courseSlug}/lessons/${next.id}`))}
      />
    </>
  )
}
