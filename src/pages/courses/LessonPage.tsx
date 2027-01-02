import { useEffect, useRef, type ReactNode } from 'react'
import { GROUPS, HANGUL_PROGRESS } from '../../features/hangul/groups.ts'
import { useNavigate, useParams } from 'react-router'
import { courseLanguage } from '../../features/content/course.ts'
import { pickLocalized } from '../../features/content/localized.ts'
import { Button } from '../../components/ui/Button.tsx'
import { useTrack } from '../../features/analytics/useTrack.ts'
import { useClassCourses } from '../../features/classes/useClassCourses.ts'
import { milestoneAt } from '../../features/courses/coursePath.ts'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { continueLesson, courseLessons, findGroup, nextPart, withLegacyParts } from '../../features/courses/path.ts'
import { useCourseLocks } from '../../features/courses/courseLock.ts'
import { pickCourseAfterIntro } from '../../features/courses/useActiveCourse.ts'
import { usePublishedCourses } from '../../features/courses/usePublishedCourses.ts'
import { lessonIdOf, partKind } from '../../features/courses/lessonParts.ts'
import { LectureAskProvider } from '../../features/lectureAsk/LectureAskProvider.tsx'
import { HangulGroupSession } from '../../features/hangul/HangulGroupSession.tsx'
import { FrameLoading, LessonPlayer, WaitForVoices } from '../../features/lessons/LessonPlayer.tsx'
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
  const { progress, markLessonDone } = useCourseProgress()
  const fromClasses = useClassCourses()
  const { isOpen } = useCourseLocks()
  const course = courses.find((c) => c.slug === courseSlug)?.course
  const lesson = course && courseLessons(course).find((l) => l.id === lessonId)
  // Anonymous counts: opened, finished, or left before the end (see analytics/events.ts)
  const track = useTrack()
  const finished = useRef(false)
  const found = lesson !== undefined
  const openedWith = useRef<{ lesson: string; milestone: ReturnType<typeof milestoneAt> }>(undefined)
  useEffect(() => {
    if (!found) return
    finished.current = false
    track({ event: 'lesson_open', course: courseSlug, lesson: lessonId })
    // track changes with the language and the setting: not a new opening
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found, courseSlug, lessonId])
  if (!lesson) {
    if (status !== 'ready') return loading
    // An old numbered part (l1~2) still opens its lesson
    return course && findGroup(course, lessonIdOf(lessonId)) ? <LessonOverviewPage lessonId={lessonIdOf(lessonId)} /> : <NotFoundPage />
  }
  const after = nextPart(course, withLegacyParts(course, progress[courseSlug], progress[HANGUL_PROGRESS]), lesson.id)
  const milestone = milestoneAt(course, withLegacyParts(course, progress[courseSlug], progress[HANGUL_PROGRESS]), lesson.id)
  // Finished already when this part was opened: doing it again finishes nothing
  if (openedWith.current?.lesson !== lessonId) openedWith.current = { lesson: lessonId, milestone }
  const reached = openedWith.current.milestone === undefined ? milestone : undefined
  const nextId = after && ('part' in after ? after.part.id : after.group.id)
  // Nothing left in the intro (progress as it is once this part is done): the button leads on to the next course
  const afterIntro = course.intro && nextId === undefined && !continueLesson(course, withLegacyParts(course, progress[courseSlug], progress[HANGUL_PROGRESS])) ? pickCourseAfterIntro(progress, courses.filter((c) => isOpen(c.slug) && courseLanguage(c.course) === courseLanguage(course)), fromClasses) : null
  const lessonPage = `/courses/${courseSlug}/lessons/${lessonIdOf(lesson.id)}`
  const title = pickLocalized(lesson.title, meaningLanguage)
  const exitPart = () => {
    if (!finished.current) track({ event: 'lesson_exit', course: courseSlug, lesson: lesson.id })
    navigate(lessonPage)
  }
  const finishPart = (score: number) => {
    finished.current = true
    track({ event: 'lesson_finish', course: courseSlug, lesson: lesson.id, score })
  }
  const onNext = afterIntro ? () => navigate(`/courses/${afterIntro.slug}`) : nextId === undefined ? undefined : () => navigate(`/courses/${courseSlug}/lessons/${nextId}`)
  const nextLabel = afterIntro ? t('today.enterCourse', { name: pickLocalized(afterIntro.course.title, meaningLanguage) }) : undefined
  const letters = GROUPS.find(({ id }) => id === lesson.hangul)
  const player = letters ? (
    <WaitForVoices key={`${courseSlug}/${lesson.id}`} onExit={exitPart}>
      <HangulGroupSession
        group={letters}
        inCourse
        title={t('hangul.done')}
        onFinished={(score) => {
          markLessonDone(courseSlug, lesson.id, score)
          finishPart(score)
        }}
        onExit={exitPart}
        actions={
          <>
            {onNext && <Button onClick={onNext}>{nextLabel ?? t('lesson.summary.next')}</Button>}
            <Button variant={onNext ? 'secondary' : 'primary'} onClick={exitPart}>
              {t('lesson.summary.later')}
            </Button>
          </>
        }
      />
    </WaitForVoices>
  ) : (
    <LessonPlayer
      // another lesson is a new session
      key={`${courseSlug}/${lesson.id}`}
      lesson={lesson}
      courseSlug={courseSlug}
      persist
      milestone={reached && { kind: reached, title: pickLocalized(reached === 'course' ? course.title : course.chapters.find((chapter) => chapter.lessons.some(({ id }) => id === lesson.id))!.title, meaningLanguage) }}
      onExit={exitPart}
      onFinished={finishPart}
      onNext={onNext}
      nextLabel={nextLabel}
    />
  )
  return (
    <>
      <title>{`${title} · ${t('app.name')}`}</title>
      {partKind(lesson.id) === 'lecture' ? <LectureAskProvider key={`${courseSlug}/${lesson.id}`} lesson={title} inviteOn={lesson.lecture?.at(-1)}>{player}</LectureAskProvider> : player}
    </>
  )
}
