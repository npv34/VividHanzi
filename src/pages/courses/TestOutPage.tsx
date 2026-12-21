import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { ButtonLink } from '../../components/ui/ButtonLink.tsx'
import type { LessonContent } from '../../features/content/course.ts'
import { requiredParts, testOutPart, type LessonGroup } from '../../features/courses/coursePath.ts'
import { lessonIdOf } from '../../features/courses/lessonParts.ts'
import { findGroup } from '../../features/courses/path.ts'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { FrameLoading } from '../../features/lessons/LessonPlayer.tsx'
import { PASS_SCORE } from '../../features/lessons/LessonSummary.tsx'
import { QuizPlayer } from '../../features/lessons/QuizPlayer.tsx'
import { QuizResult } from '../../features/lessons/components/QuizResult.tsx'
import { TEST_OUT_QUESTIONS } from '../../features/lessons/steps.ts'
import { t } from '../../i18n/index.ts'
import { NotFoundPage } from '../NotFoundPage.tsx'
import { CourseGate } from './CourseGate.tsx'

/** A quiz of one lesson's questions; passing marks it done (no SRS writes). */
export function TestOutPage() {
  const { courseSlug = '', lessonId = '' } = useParams()
  const navigate = useNavigate()
  return (
    <CourseGate loading={<FrameLoading label={t('quiz.loading')} onExit={() => navigate(`/courses/${courseSlug}`)} />}>
      {(slug, course) => {
        const group = findGroup(course, lessonIdOf(lessonId))
        const lesson = group && testOutPart(group)
        return group && lesson ? (
          <>
            <title>{`${t('courses.testOut')} · ${t('app.name')}`}</title>
            <TestOut key={group.id} slug={slug} group={group} lesson={lesson} />
          </>
        ) : (
          <NotFoundPage />
        )
      }}
    </CourseGate>
  )
}

const scoreOf = ({ correct, graded }: { correct: number; graded: number }) => (graded > 0 ? correct / graded : 0)

function TestOut({ slug, group, lesson }: { slug: string; group: LessonGroup; lesson: LessonContent }) {
  const navigate = useNavigate()
  const { markLessonsDone } = useCourseProgress()
  const [result, setResult] = useState<{ correct: number; graded: number } | null>(null)
  const back = `/courses/${slug}/lessons/${group.id}`
  if (result) {
    const score = scoreOf(result)
    const passed = score >= PASS_SCORE
    return (
      <QuizResult title={t('courses.testOut')} {...result} onRetry={passed ? undefined : () => setResult(null)}>
        <p>{t(passed ? 'courses.testOutPassed' : 'courses.testOutFailed', { percent: Math.round(score * 100) })}</p>
        <ButtonLink to={back}>{t('courses.backToLesson')}</ButtonLink>
      </QuizResult>
    )
  }
  return (
    <QuizPlayer
      chunks={[{ lesson, count: TEST_OUT_QUESTIONS }]}
      intro={{
        title: t('courses.testOut'),
        points: (count) => [t('courses.testOutIntro'), t('quiz.introCount', { count }), t('courses.testOutIntroPass', { percent: PASS_SCORE * 100 }), t('courses.testOutIntroFail')],
      }}
      onExit={() => navigate(back)}
      onDone={([done = { correct: 0, graded: 0 }]) => {
        const value = scoreOf(done)
        if (value >= PASS_SCORE) markLessonsDone(slug, requiredParts(group).map((p) => p.id), value)
        setResult(done)
      }}
    />
  )
}
