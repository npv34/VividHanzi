import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { ButtonLink } from '../../components/ui/ButtonLink.tsx'
import { pickLocalized } from '../../features/content/localized.ts'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { groupParts, requiredParts } from '../../features/courses/coursePath.ts'
import { LockedCourse } from '../../features/courses/components/LockedCourse.tsx'
import { useCourseLocks } from '../../features/courses/courseLock.ts'
import { continueLesson, withLegacyParts, PLACEMENT_MAX_WRONG, placementChunks, placementPassedChapters } from '../../features/courses/path.ts'
import { FrameLoading } from '../../features/lessons/LessonPlayer.tsx'
import { PASS_SCORE } from '../../features/lessons/LessonSummary.tsx'
import { QuizPlayer } from '../../features/lessons/QuizPlayer.tsx'
import { useSettings } from '../../features/settings/settingsContext.ts'
import { t } from '../../i18n/index.ts'
import { CourseGate } from './CourseGate.tsx'

export function PlacementPage() {
  const { courseSlug = '' } = useParams()
  const navigate = useNavigate()
  return (
    <CourseGate evenLocked loading={<FrameLoading label={t('quiz.loading')} onExit={() => navigate(`/courses/${courseSlug}`)} />}>
      {(slug, course) => (
        <>
          <title>{`${t('courses.placement')} · ${t('app.name')}`}</title>
          <Placement slug={slug} course={course} />
        </>
      )}
    </CourseGate>
  )
}

/** A short quiz over the chapters; the passed ones are marked done and the course starts after them (no SRS writes). */
function Placement({ slug, course }: { slug: string; course: Parameters<typeof placementChunks>[0] }) {
  const navigate = useNavigate()
  const { progress, markLessonsDone, startCourse } = useCourseProgress()
  const { settings } = useSettings()
  const [chunks] = useState(() => placementChunks(course))
  const [finished, setFinished] = useState(false)
  const back = `/courses/${slug}`
  const { lockOf } = useCourseLocks()
  if (finished) {
    // No chapter passed: a locked course stays locked, so the way on is the course before it
    const first = lockOf(slug)
    if (first) return <LockedCourse first={first} />
    const next = continueLesson(course, withLegacyParts(course, progress[slug]))
    return (
      <div className="flex flex-col gap-4">
        <p>
          {next
            ? t('courses.placementStart', { lesson: pickLocalized(next.title, settings.meaningLanguage) })
            : t('courses.finished')}
        </p>
        <ButtonLink to={next ? `${back}/lessons/${next.id}` : back} className="self-start">
          {t('courses.startLearning')}
        </ButtonLink>
      </div>
    )
  }
  return (
    <QuizPlayer
      chunks={chunks}
      stopAfter={(r) => r.graded === 0 || (r.graded - r.correct) / r.graded >= PLACEMENT_MAX_WRONG}
      onExit={() => navigate(back)}
      onDone={(results) => {
        const passed = placementPassedChapters(results)
        if (passed > 0) {
          const last = chunks[passed - 1]!.chapterIndex
          markLessonsDone(slug, course.chapters.slice(0, last + 1).flatMap((c) => groupParts(c).flatMap((g) => requiredParts(g).map((p) => p.id))), PASS_SCORE)
        }
        startCourse(slug)
        setFinished(true)
      }}
    />
  )
}
