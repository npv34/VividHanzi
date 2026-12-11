import { useNavigate, useParams } from 'react-router'
import { pickLocalized } from '../../features/content/localized.ts'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { lessonIdOf } from '../../features/courses/lessonParts.ts'
import { courseLessons, findGroup, nextPart, withLegacyParts } from '../../features/courses/path.ts'
import { usePublishedCourses } from '../../features/courses/usePublishedCourses.ts'
import { LessonPlayer } from '../../features/lessons/LessonPlayer.tsx'
import { useSettings } from '../../features/settings/settingsContext.ts'
import { t } from '../../i18n/index.ts'
import { NotFoundPage } from '../NotFoundPage.tsx'
import { LessonOverviewPage } from './LessonOverviewPage.tsx'

/** A lesson (its parts) or one part of a published course (retired courses still open). */
export function LessonPage() {
  const { lessonId = '' } = useParams()
  return lessonId.includes('~') ? <LessonPartPage /> : <LessonOverviewPage lessonId={lessonId} />
}

function LessonPartPage() {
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
    // An old numbered part (l1~2) still opens its lesson
    return course && findGroup(course, lessonIdOf(lessonId)) ? <LessonOverviewPage lessonId={lessonIdOf(lessonId)} /> : <NotFoundPage />
  }
  const after = nextPart(course, withLegacyParts(course, progress[courseSlug]), lesson.id)
  const nextId = after && ('part' in after ? after.part.id : after.group.id)
  const lessonPage = `/courses/${courseSlug}/lessons/${lessonIdOf(lesson.id)}`
  return (
    <>
      <title>{`${pickLocalized(lesson.title, meaningLanguage)} · ${t('app.name')}`}</title>
      <LessonPlayer
        // another lesson is a new session
        key={`${courseSlug}/${lesson.id}`}
        lesson={lesson}
        courseSlug={courseSlug}
        persist
        onExit={() => navigate(lessonPage)}
        onNext={nextId === undefined ? undefined : (() => navigate(`/courses/${courseSlug}/lessons/${nextId}`))}
      />
    </>
  )
}
