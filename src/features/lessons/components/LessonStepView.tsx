import type { ReactNode } from 'react'
import { useDictionary } from '../../dictionary/dictionaryContext.ts'
import { ExerciseView } from '../../practice/components/ExerciseView.tsx'
import { SessionFrame } from '../../practice/components/SessionFrame.tsx'
import { WritingExercise } from '../../practice/components/WritingExercise.tsx'
import { createExerciseResult } from '../../practice/session.ts'
import type { Exercise, ExerciseResult } from '../../practice/types.ts'
import { SkipListeningContext } from '../../practice/actionBar.ts'
import { isListening } from '../session.ts'
import { RunContext } from '../runContext.ts'
import type { LessonStep } from '../steps.ts'
import { ComprehensionQuestion } from './ComprehensionQuestion.tsx'
import { DialogueStep } from './DialogueStep.tsx'
import { FillBlankQuestion } from './FillBlankQuestion.tsx'
import { GrammarStep } from './GrammarStep.tsx'
import { IntroStep } from './IntroStep.tsx'
import { LectureQuestion } from './LectureQuestion.tsx'
import { LectureStep } from './LectureStep.tsx'
import { ListenChoiceQuestion } from './ListenChoiceQuestion.tsx'
import { ListenTonesQuestion } from './ListenTonesQuestion.tsx'
import { ListenMeaningQuestion } from './ListenMeaningQuestion.tsx'
import { DictationQuestion } from './DictationQuestion.tsx'
import { PictureChoiceQuestion } from './PictureChoiceQuestion.tsx'
import { SentenceOrderQuestion } from './SentenceOrderQuestion.tsx'
import { SpeakStep, type CheckedReading } from './SpeakStep.tsx'

type LessonStepViewProps = {
  step: LessonStep
  /** Changes with each step: the body starts from scratch while the frame stays. */
  stepKey: string | number
  progressText: string
  /** The short count the bar shows, e.g. "3/12". */
  count?: string
  /** Position in the progress bar. */
  value: number
  max: number
  onAnswer: (correct: boolean, record?: () => void) => void
  onContinue: () => void
  onExit: () => void
  /** "I can't listen now", on a question to hear; without it there is no such button. */
  onCannotListen?: () => void
  /** Undoes the last answer (the review only). */
  onUndo?: () => void
  /** What a sentence read aloud sounded like (the speaking session sums it up). */
  onRead?: (reading: CheckedReading) => void
  /** Right answers in a row so far, to praise a run; without it (quiz) none is praised. */
  run?: number
  /** Shown at the top of the middle part. */
  notice?: ReactNode
  /** Without it (quiz, preview) practice answers are not recorded. */
  recordResult?: (result: ExerciseResult) => void
}

/** One lesson step inside its frame; the caller owns the session state. */
export function LessonStepView({ step, stepKey, progressText, count, value, max, onAnswer: answer, onContinue: next, onExit, onCannotListen, onUndo, onRead, run, notice, recordResult }: LessonStepViewProps) {
  const dictionary = useDictionary()
  return (
    <RunContext value={run}>
      <SessionFrame progressText={progressText} count={count} value={value} max={max} onExit={onExit} onUndo={onUndo} notice={notice}>
        {(lookUp) => {
          const practice = (exercise: Exercise) => (
            <ExerciseView
              exercise={exercise}
              dictionary={dictionary}
              onAnswer={(correct, skills) => answer(correct, recordResult && (() => recordResult(createExerciseResult(exercise, correct, skills))))}
              onSkip={next}
              onLookUp={lookUp}
            />
          )
          const body = () => {
            switch (step.kind) {
              case 'intro':
                return <IntroStep item={step.item} onContinue={next} />
              case 'grammar':
                return <GrammarStep note={step.note} onContinue={next} />
              case 'dialogue':
                return <DialogueStep content={step.reading} onContinue={next} />
              case 'speak':
                return <SpeakStep sentence={step.sentence} onContinue={next} onCannotSpeak={onExit} onRead={onRead} />
              case 'lecture':
                return <LectureStep block={step.block} onContinue={next} />
              case 'lecture-ask':
                return <LectureQuestion block={step.block} onAnswer={answer} />
              case 'practice':
                return practice(step.exercise)
              case 'writing': {
                const exercise = { type: 'writing', item: step.item } as const
                return (
                  <WritingExercise
                    exercise={exercise}
                    dictionary={dictionary}
                    onAnswer={(correct) => answer(correct, recordResult && (() => recordResult(createExerciseResult(exercise, correct))))}
                    onSkip={next}
                    onLookUp={lookUp}
                    inLesson
                  />
                )
              }
              case 'lesson': {
                const { exercise } = step
                switch (exercise.type) {
                  case 'listen-choice':
                    return <ListenChoiceQuestion exercise={exercise} onAnswer={answer} />
                  case 'listen-tones':
                    return <ListenTonesQuestion exercise={exercise} onAnswer={answer} />
                  case 'listen-meaning':
                    return <ListenMeaningQuestion exercise={exercise} onAnswer={answer} />
                  case 'dictation':
                    return <DictationQuestion exercise={exercise} onAnswer={answer} />
                  case 'picture-choice':
                    return <PictureChoiceQuestion exercise={exercise} onAnswer={answer} />
                  case 'sentence-order':
                    return <SentenceOrderQuestion exercise={exercise} onAnswer={answer} />
                  case 'fill-blank':
                    return <FillBlankQuestion exercise={exercise} onAnswer={answer} />
                  case 'comprehension':
                    return <ComprehensionQuestion exercise={exercise} onAnswer={answer} />
                }
              }
            }
          }
          return (
            <SkipListeningContext value={isListening(step) ? onCannotListen : undefined}>
              <div key={stepKey}>{body()}</div>
            </SkipListeningContext>
          )
        }}
      </SessionFrame>
    </RunContext>
  )
}
