import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { t } from '../../i18n/index.ts'
import { getStudyItemId } from '../dictionary/studyItem.ts'
import { SessionFrame } from '../practice/components/SessionFrame.tsx'
import { QuestionTag } from '../practice/components/QuestionHead.tsx'
import { SessionSummary } from '../practice/components/SessionSummary.tsx'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'
import { useProgress } from '../progress/progressContext.ts'
import type { ProgressData } from '../progress/types.ts'
import { useCheckIn } from '../progress/useCheckIn.tsx'
import { stopSpeaking } from '../speech/speech.ts'
import { LessonStepView } from './components/LessonStepView.tsx'
import { SpeechStuckNote } from './LessonPlayer.tsx'
import { answerStep, isFinished, isListening, passListening, sessionPosition, skipStep, startLessonSession, type LessonSessionState } from './session.ts'
import { recapOf, type ReviewStep } from './reviewRecap.ts'

export type { ReviewStep } from './reviewRecap.ts'

type ReviewSessionProps = {
  steps: readonly ReviewStep[]
  onRestart: () => void
  /** The summary says what the session did (the daily session). */
  recap?: boolean
  /** The ✕ button: leaves the session. */
  onExit: () => void
}

/** Home's quick review: word exercises and lesson questions in one session, the missed ones asked again until right. */
export function ReviewSession({ steps, onRestart, onExit, recap = false }: ReviewSessionProps) {
  const [state, setState] = useState(() => startLessonSession(steps.map(({ step }) => step)))
  // Before each answer, to undo them one by one: the session, and the progress when the step was shown
  const [answered, setAnswered] = useState<{ state: LessonSessionState; progress: ProgressData }[]>([])
  const { progress, recordResult, recordQuestion, recordStudy, restoreProgress } = useProgress()
  const [shown, setShown] = useState({ state, progress })
  if (shown.state !== state) setShown({ state, progress })
  const navigate = useNavigate()
  const { code } = useLanguagePack()
  const checkIn = useCheckIn()
  // A double tap must not answer the next step too
  const handled = useRef<LessonSessionState>(undefined)
  useEffect(() => stopSpeaking, [])

  const once = (action: () => void) => {
    if (handled.current === state) return
    handled.current = state
    action()
  }
  const [muted, setMuted] = useState(false)
  const quiet = (next: LessonSessionState, silent = muted) => (silent ? passListening(next, skipStep) : next)
  const last = answered.at(-1)
  const undo =
    last &&
    (() => {
      const step = last.state.queue[last.state.index]!
      restoreProgress(last.progress, step.kind === 'practice' ? [getStudyItemId(step.exercise.item)] : [], steps[step.origin]!.question)
      handled.current = undefined
      setAnswered(answered.slice(0, -1))
      setState(last.state)
    })

  const total = state.queue.filter((step) => !step.retry).length
  if (isFinished(state)) {
    const { correct, graded } = state.firstTry
    return (
      <SessionFrame progressText={t('practice.progress', { current: total, total })} value={total} max={total} onExit={onExit} onUndo={checkIn.screen ? undefined : undo}>
        {() =>
          checkIn.screen ?? (
            <SessionSummary
              summary={{ total: graded, correct, wrong: graded - correct }}
              missedItems={state.missed}
              recap={recap ? recapOf(steps) : undefined}
              onRestart={onRestart}
              onLeave={(to) => checkIn.leave(() => navigate(to))}
            />
          )
        }
      </SessionFrame>
    )
  }

  const step = state.queue[state.index]!
  const { question } = steps[step.origin]!
  const position = sessionPosition(state)
  const { retry } = position
  const answer = (correct: boolean, record?: () => void) =>
    once(() => {
      record?.()
      if (question !== undefined) {
        // Like a word's answer, each one counts for the day; only the first counts for the book
        recordStudy(correct, code)
        if (!retry) recordQuestion(question, correct)
      }
      setAnswered([...answered, { state, progress: shown.progress }])
      setState(quiet(answerStep(state, correct, Math.random, Infinity)))
    })

  return (
    <LessonStepView
      // After a skip, another step has the same position
      stepKey={`${state.index}:${step.origin}`}
      step={step}
      progressText={t(retry ? 'session.retryProgress' : 'practice.progress', { current: position.index + 1, total: position.total })}
      value={position.index}
      max={position.total}
      onAnswer={answer}
      onContinue={() => once(() => setState(quiet(skipStep(state))))}
      // A session of listening has nothing left without it
      onCannotListen={
        state.queue.every(isListening)
          ? undefined
          : () =>
              once(() => {
                stopSpeaking()
                setMuted(true)
                setState(quiet(state, true))
              })
      }
      onExit={onExit}
      onUndo={undo}
      run={state.run}
      notice={
        <>
          <SpeechStuckNote />
          {retry && <QuestionTag kind="missed" />}
        </>
      }
      recordResult={(result) => recordResult({ ...result, ...(retry && { retry: true as const }) })}
    />
  )
}
