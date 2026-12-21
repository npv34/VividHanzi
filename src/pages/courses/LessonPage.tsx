import type { ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { courseLanguage } from '../../features/content/course.ts'
import { pickLocalized } from '../../features/content/localized.ts'
import { useClassCourses } from '../../features/classes/useClassCourses.ts'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { continueLesson, courseLessons, findGroup, nextPart, withLegacyParts } from '../../features/courses/path.ts'
import { useCourseLocks } from '../../features/courses/courseLock.ts'
import { pickCourseAfterIntro } from '../../features/courses/useActiveCourse.ts'
import { usePublishedCourses } from '../../features/courses/usePublishedCourses.ts'
import { lessonIdOf, partKind } from '../../features/courses/lessonParts.ts'
import { LectureAskProvider } from '../../features/lectureAsk/LectureAskProvider.tsx'
import { FrameLoading, LessonPlayer } from '../../features/lessons/LessonPlayer.tsx'
import { useSettings } from '../../features/settings/settingsContext.ts'
import { t } from '../../i18n/index.ts'
import { NotFoundPage } from '../NotFoundPage.tsx'
import { CourseGate } from './CourseGate.tsx'
import { LessonOverviewPage } from './LessonOverviewPage.tsx'

/** A lesson (its parts) or one part of a published course (retired courses still open). */
export function LessonPage() {
  const { courseSlug = '', lessonId = '' } = useParams()
  const navigate = useNavigate()
  if (!lessonId.includes('~')) return <LessonOverviewPage lessonId={lessonId} />
  const loading = <FrameLoading label={t('lesson.loading')} onExit={() => navigate(`/courses/${courseSlug}/lessons/${lessonIdOf(lessonId)}`)} />
  return <CourseGate loading={loading}>{() => <LessonPartPage loading={loading} />}</CourseGate>
}

function LessonPartPage({ loading }: { loading: ReactNode }) {
  const { courseSlug = '', lessonId = '' } = useParams()
  const navigate = useNavigate()
  const { courses, status } = usePublishedCourses({ anyLanguage: true })
  const { meaningLanguage } = useSettings().settings
  const { progress } = useCourseProgress()
  const fromClasses = useClassCourses()
  const { isOpen } = useCourseLocks()
  const course = courses.find((c) => c.slug === courseSlug)?.course
  const lesson = course && courseLessons(course).find((l) => l.id === lessonId)
  if (!lesson) {
    if (status !== 'ready') return loading
    // An old numbered part (l1~2) still opens its lesson
    return course && findGroup(course, lessonIdOf(lessonId)) ? <LessonOverviewPage lessonId={lessonIdOf(lessonId)} /> : <NotFoundPage />
  }
  const after = nextPart(course, withLegacyParts(course, progress[courseSlug]), lesson.id)
  const nextId = after && ('part' in after ? after.part.id : after.group.id)
  // Nothing left in the intro (progress as it is once this part is done): the button leads on to the next course
  const afterIntro = course.intro && nextId === undefined && !continueLesson(course, withLegacyParts(course, progress[courseSlug])) ? pickCourseAfterIntro(progress, courses.filter((c) => isOpen(c.slug) && courseLanguage(c.course) === courseLanguage(course)), fromClasses) : null
  const lessonPage = `/courses/${courseSlug}/lessons/${lessonIdOf(lesson.id)}`
  const title = pickLocalized(lesson.title, meaningLanguage)
  const player = (
    <LessonPlayer
      // another lesson is a new session
      key={`${courseSlug}/${lesson.id}`}
      lesson={lesson}
      courseSlug={courseSlug}
      persist
      onExit={() => navigate(lessonPage)}
      onNext={afterIntro ? () => navigate(`/courses/${afterIntro.slug}`) : nextId === undefined ? undefined : () => navigate(`/courses/${courseSlug}/lessons/${nextId}`)}
      nextLabel={afterIntro ? t('today.enterCourse', { name: pickLocalized(afterIntro.course.title, meaningLanguage) }) : undefined}
    />
  )
  return (
    <>
      <title>{`${title} · ${t('app.name')}`}</title>
      {partKind(lesson.id) === 'lecture' ? <LectureAskProvider key={`${courseSlug}/${lesson.id}`} lesson={title} inviteOn={lesson.lecture?.at(-1)}>{player}</LectureAskProvider> : player}
    </>
  )
}
