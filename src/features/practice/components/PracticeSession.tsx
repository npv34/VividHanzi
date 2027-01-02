import { useReducer, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { t } from '../../../i18n/index.ts'
import type { Dictionary } from '../../dictionary/dictionary.ts'
import { useProgress } from '../../progress/progressContext.ts'
import { useCheckIn } from '../../progress/useCheckIn.tsx'
import {
  createExerciseResult,
  createSessionState,
  getCurrentExercise,
  getFirstAttemptResults,
  getLastAnswer,
  isRetry,
  sessionReducer,
  summarizeResults,
} from '../session.ts'
import type { Exercise, ExerciseResult } from '../types.ts'
import { QuestionTag } from './QuestionHead.tsx'
import { ExerciseView } from './ExerciseView.tsx'
import { SessionFrame } from './SessionFrame.tsx'
import { SessionSummary } from './SessionSummary.tsx'

type PracticeSessionProps = {
  exercises: readonly Exercise[]
  dictionary: Dictionary
  /** Called with each answer, to save it to progress right away. */
  onResult: (result: ExerciseResult) => void
  onRestart: () => void
  /** The ✕ button: leaves the session. */
  onExit: () => void
  /** Shown at the top of the middle part. */
  notice?: ReactNode
}

/**
 * A practice session: shows the exercises one by one and, at the end, the
 * summary. All the logic lives in session.ts; this only renders.
 *
 * Undo undoes the last answer: the session returns to that exercise and the
 * item's progress goes back to how it was when the exercise was shown.
 */
export function PracticeSession({ exercises, dictionary, onResult, onRestart, onExit, notice }: PracticeSessionProps) {
  const [state, dispatch] = useReducer(sessionReducer, exercises, createSessionState)
  const { progress, restoreProgress } = useProgress()
  const navigate = useNavigate()
  const checkIn = useCheckIn()
  // The progress when the current exercise was shown, to undo its answer later
  // (updated while rendering, the React way of adjusting state to a change)
  const [shown, setShown] = useState({ index: state.currentIndex, progress })
  if (shown.index !== state.currentIndex) setShown({ index: state.currentIndex, progress })
  const exercise = getCurrentExercise(state)

  const lastAnswer = getLastAnswer(state)
  const undo =
    lastAnswer &&
    (() => {
      restoreProgress(lastAnswer.progress, [lastAnswer.itemId])
      dispatch({ type: 'back' })
    })

  // The exercises asked again are counted apart, so the total never grows
  const total = state.firstAttemptCount
  if (!exercise) {
    const firstAttempts = getFirstAttemptResults(state)
    const missedItems = firstAttempts.flatMap((result, index) =>
      result.correct ? [] : [state.exercises[index]!.item],
    )
    return (
      <SessionFrame progressText={t('practice.progress', { current: total, total })} value={total} max={total} onExit={onExit} onUndo={checkIn.screen ? undefined : undo}>
        {() =>
          checkIn.screen ?? (
            <SessionSummary summary={summarizeResults(firstAttempts)} missedItems={missedItems} onRestart={onRestart} onLeave={(to) => checkIn.leave(() => navigate(to))} />
          )
        }
      </SessionFrame>
    )
  }

  const retry = isRetry(state)
  const index = state.currentIndex - (retry ? total : 0)
  const max = retry ? state.exercises.length - total : total

  return (
    <SessionFrame
      progressText={t(retry ? 'session.retryProgress' : 'practice.progress', { current: index + 1, total: max })}
      value={index}
      max={max}
      onExit={onExit}
      onUndo={undo}
      notice={notice}
    >
      {(lookUp) => (
        <>
          {retry && <QuestionTag kind="missed" />}
          {/* key: each exercise is a new component, so its state (e.g. "revealed") starts from scratch */}
          <ExerciseView
            key={state.currentIndex}
            exercise={exercise}
            dictionary={dictionary}
            onAnswer={(correct, skills) => {
              onResult({ ...createExerciseResult(exercise, correct, skills), ...(retry && { retry: true as const }) })
              dispatch({ type: 'answer', correct, skills, progress: shown.progress })
            }}
            onSkip={() => dispatch({ type: 'skip' })}
            onLookUp={lookUp}
          />
        </>
      )}
    </SessionFrame>
  )
}
