import { useState } from 'react'
import { HANGUL_PROGRESS } from '../../features/hangul/groups.ts'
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
import { QuizResult } from '../../features/lessons/components/QuizResult.tsx'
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
  const [result, setResult] = useState<{ correct: number; graded: number; passed: number } | null>(null)
  const back = `/courses/${slug}`
  const { lockOf } = useCourseLocks()
  if (result) {
    // No chapter passed: a locked course stays locked, so the way on is the course before it
    const first = lockOf(slug)
    const next = continueLesson(course, withLegacyParts(course, progress[slug], progress[HANGUL_PROGRESS]))
    return (
      <QuizResult title={t('courses.placement')} {...result} onRetry={result.passed < chunks.length ? () => setResult(null) : undefined}>
        <p>{t('courses.placementPassed', { passed: result.passed, total: chunks.length })}</p>
        {first ? (
          <LockedCourse first={first} />
        ) : (
          <>
            <p>
              {next
                ? t('courses.placementStart', { lesson: pickLocalized(next.title, settings.meaningLanguage) })
                : t('courses.finished')}
            </p>
            <ButtonLink to={next ? `${back}/lessons/${next.id}` : back}>{t('courses.startLearning')}</ButtonLink>
          </>
        )}
      </QuizResult>
    )
  }
  return (
    <QuizPlayer
      chunks={chunks}
      intro={{
        title: t('courses.placement'),
        points: (count) => [
          t('courses.placementIntro', { course: pickLocalized(course.title, settings.meaningLanguage) }),
          t('courses.placementIntroCount', { count }),
          t('courses.placementIntroPass', { percent: Math.round((1 - PLACEMENT_MAX_WRONG) * 100) }),
        ],
      }}
      stopAfter={(r) => r.graded === 0 || (r.graded - r.correct) / r.graded >= PLACEMENT_MAX_WRONG}
      onExit={() => navigate(back)}
      onDone={(results) => {
        const passed = placementPassedChapters(results)
        if (passed > 0) {
          const last = chunks[passed - 1]!.chapterIndex
          markLessonsDone(slug, course.chapters.slice(0, last + 1).flatMap((c) => groupParts(c).flatMap((g) => requiredParts(g).map((p) => p.id))), PASS_SCORE)
        }
        startCourse(slug)
        const sum = (key: 'correct' | 'graded') => results.reduce((total, r) => total + r[key], 0)
        setResult({ correct: sum('correct'), graded: sum('graded'), passed })
      }}
    />
  )
}
