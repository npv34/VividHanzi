import { useCallback, type ReactNode } from 'react'
import { t } from '../../i18n/index.ts'
import { useCourseProgress } from '../courses/courseProgressContext.ts'
import { useProgress } from '../progress/progressContext.ts'
import { canSpeak } from '../speech/speech.ts'
import { HANGUL_PROGRESS, type HangulGroup } from './groups.ts'
import { buildHangulSteps, buildLetterReview, lettersUpTo } from './hangul.ts'
import { HangulSession } from './HangulSession.tsx'
import { letterLevels, weakLetters } from './letterLevels.ts'

/** How well each letter met so far is known. */
export function useLetterLevels() {
  const { progress } = useProgress()
  const done = useCourseProgress().progress[HANGUL_PROGRESS]
  return { levels: letterLevels(progress, done), weak: weakLetters(progress, done, new Date()) }
}

/** One group of letters, from the alphabet page or as a part of a lesson (`inCourse`): done in one, done in both. */
export function HangulGroupSession({ group, inCourse = false, onFinished, title, actions, onExit }: { group: HangulGroup; inCourse?: boolean; onFinished?: (score: number) => void; title: string; actions: ReactNode; onExit: () => void }) {
  const { levels } = useLetterLevels()
  const { markLessonDone } = useCourseProgress()
  const finish = useCallback(
    (score: number) => {
      markLessonDone(HANGUL_PROGRESS, group.id, score)
      onFinished?.(score)
    },
    [markLessonDone, group, onFinished],
  )
  return (
    <HangulSession
      // A course teaches the groups in its own order: only what was met there. The alphabet page goes through them in order
      build={() => buildHangulSteps(group, { canSpeak: canSpeak('ko'), random: Math.random, known: [...(inCourse ? [] : lettersUpTo(group)), ...levels.keys()] })}
      onFinished={finish}
      title={title}
      letters={group.letters}
      actions={actions}
      onExit={onExit}
    />
  )
}

/** The letters known least, questions only. */
export function LetterReviewSession({ actions, onExit }: { actions: ReactNode; onExit: () => void }) {
  const { levels, weak } = useLetterLevels()
  return (
    <HangulSession
      build={() => buildLetterReview(weak, { canSpeak: canSpeak('ko'), random: Math.random, known: [...levels.keys()] })}
      title={t('hangul.reviewed')}
      actions={actions}
      onExit={onExit}
    />
  )
}
