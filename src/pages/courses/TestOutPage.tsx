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

function TestOut({ slug, group, lesson }: { slug: string; group: LessonGroup; lesson: LessonContent }) {
  const navigate = useNavigate()
  const { markLessonsDone } = useCourseProgress()
  const [score, setScore] = useState<number | null>(null)
  const back = `/courses/${slug}/lessons/${group.id}`
  if (score !== null) {
    const percent = Math.round(score * 100)
    return (
      <div className="flex flex-col gap-4">
        <p>{t(score >= PASS_SCORE ? 'courses.testOutPassed' : 'courses.testOutFailed', { percent })}</p>
        <ButtonLink to={back} className="self-start">
          {t('courses.backToLesson')}
        </ButtonLink>
      </div>
    )
  }
  return (
    <QuizPlayer
      chunks={[{ lesson, count: TEST_OUT_QUESTIONS }]}
      onExit={() => navigate(back)}
      onDone={([result]) => {
        const value = result && result.graded > 0 ? result.correct / result.graded : 0
        if (value >= PASS_SCORE) markLessonsDone(slug, requiredParts(group).map((p) => p.id), value)
        setScore(value)
      }}
    />
  )
}
