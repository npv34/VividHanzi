import { useEffect, useId, useRef, type ReactNode } from 'react'
import { t } from '../../../i18n/index.ts'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { useFeedbackSound } from '../../sounds/useFeedbackSound.ts'
import { SpeakButtons } from './SpeakButtons.tsx'

type LessonFeedbackProps = {
  correct: boolean
  /** Instead of "Correct!" or "Not quite", e.g. "Done, with some help". */
  title?: string
  /** Whether a wrong answer gets the "Correct answer" label; off when `title` already says what happened. */
  labelAnswer?: boolean
  /** The right answer, in full. */
  answer: ReactNode
  translation?: string
  /** What "listen again" reads; no buttons without it. */
  speakText?: string
  /** The listen buttons under the answer, not beside it: a whole sentence needs the width on a phone. */
  sentence?: boolean
  onContinue: () => void
}

/** Shown right after an answer: right or wrong, the answer, its translation, listen again, "Continue". */
export function LessonFeedback({ correct, title, labelAnswer = true, answer, translation, speakText, sentence = false, onContinue }: LessonFeedbackProps) {
  const continueRef = useRef<HTMLButtonElement>(null)
  const feedbackId = useId()
  useFeedbackSound(correct ? 'correct' : 'wrong')
  useEffect(() => {
    continueRef.current?.focus()
    navigator.vibrate?.(correct ? 30 : [60, 40, 60])
  }, [correct])

  return (
    <ActionBar tone={correct ? 'correct' : 'wrong'}>
      <div data-testid="feedback-panel" className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <span
            data-testid="feedback-icon"
            aria-hidden
            className={`flex size-10 shrink-0 items-center justify-center rounded-full text-on-accent ${correct ? 'bg-success' : 'bg-danger'}`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="size-5">
              <path d={correct ? 'M5 12.5l4.5 4.5L19 7.5' : 'M6 6l12 12M18 6L6 18'} />
            </svg>
          </span>
          <div id={feedbackId} className="min-w-0 flex-1">
            <p className={`text-lg font-semibold ${correct ? 'text-success' : 'text-danger'}`}>
              {title ?? t(correct ? 'practice.choice.correct' : 'practice.choice.incorrect')}
            </p>
            {!correct && labelAnswer && <p className="mt-1 text-sm text-ink-muted">{t('lesson.correctAnswer')}</p>}
            <p className="mt-1 text-xl">{answer}</p>
            {translation && <p className="mt-1 text-ink-muted">{translation}</p>}
            {speakText && sentence && <SpeakButtons text={speakText} className="mt-2" start />}
          </div>
          {speakText && !sentence && <SpeakButtons text={speakText} />}
        </div>
        <button
          ref={continueRef}
          type="button"
          aria-describedby={feedbackId}
          className={`raised min-h-11 w-full rounded-xl px-5 py-2.5 text-base font-semibold text-on-accent transition ${correct ? 'bg-success [--edge:var(--color-success-edge)] hover:bg-success/85' : 'bg-danger [--edge:var(--color-danger-edge)] hover:bg-danger/85'}`}
          onClick={onContinue}
        >
          {t('practice.continue')}
        </button>
      </div>
    </ActionBar>
  )
}
