import { use, useEffect, useId, useRef, type ReactNode } from 'react'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { Mascot } from '../../../components/ui/Mascot.tsx'
import { t } from '../../../i18n/index.ts'
import type { GrammarNote } from '../../grammar/types.ts'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { useFeedbackSound } from '../../sounds/useFeedbackSound.ts'
import { RunContext } from '../runContext.ts'
import { SpeakButtons } from './SpeakButtons.tsx'

/** A run of right answers is praised each time it grows by this many. */
const PRAISE_EVERY = 5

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
  /** The grammar behind the question, shown when the answer is wrong. */
  note?: GrammarNote | undefined
  onContinue: () => void
}

/** Shown right after an answer: right or wrong, the answer, its translation, listen again, "Continue". */
export function LessonFeedback({ correct, title, labelAnswer = true, answer, translation, speakText, sentence = false, note, onContinue }: LessonFeedbackProps) {
  const continueRef = useRef<HTMLButtonElement>(null)
  const feedbackId = useId()
  const praiseId = useId()
  // This answer reaches the session only on "Continue": count it here
  const before = use(RunContext)
  const run = correct && before !== undefined ? before + 1 : 0
  const praised = run > 0 && run % PRAISE_EVERY === 0
  useFeedbackSound(correct ? 'correct' : 'wrong')
  useEffect(() => {
    continueRef.current?.focus()
    navigator.vibrate?.(correct ? 30 : [60, 40, 60])
  }, [correct])

  return (
    <ActionBar tone={correct ? 'correct' : 'wrong'}>
      <div data-testid="feedback-panel" className="anim-up flex flex-col gap-3">
        {praised && (
          // A row of its own: beside the listen buttons a phone has no room for it
          <p id={praiseId} className="anim-pop self-center rounded-full bg-gold px-4 py-0.5 font-semibold text-on-gold">
            {t('lesson.run', { count: run })}
          </p>
        )}
        <div className="flex items-start gap-3">
          <span aria-hidden className="anim-pop relative shrink-0">
            <Mascot pose={!correct ? 'cheer' : praised ? 'party' : 'happy'} className="w-14" />
            <span data-testid="feedback-icon" className={`absolute -right-1 bottom-0 flex size-6 items-center justify-center rounded-full text-on-accent ${correct ? 'bg-success' : 'bg-danger'}`}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="size-4">
                <path d={correct ? 'M5 12.5l4.5 4.5L19 7.5' : 'M6 6l12 12M18 6L6 18'} />
              </svg>
            </span>
          </span>
          <div id={feedbackId} className="min-w-0 flex-1">
            <p className={`text-xl font-bold ${correct ? 'text-success' : 'text-danger'}`}>
              {title ?? t(correct ? 'practice.choice.correct' : 'practice.choice.incorrect')}
            </p>
            {!correct && labelAnswer && <p className="mt-1 text-sm text-ink-muted">{t('lesson.correctAnswer')}</p>}
            <p className="mt-1 text-xl">{answer}</p>
            {translation && <p className="mt-1 text-ink-muted">{translation}</p>}
            {speakText && sentence && <SpeakButtons text={speakText} className="mt-2" start />}
          </div>
          {speakText && !sentence && <SpeakButtons text={speakText} compact className="shrink-0 flex-nowrap" />}
        </div>
        {!correct && note && (
          // Closed: on a phone the whole explanation would cover the question
          <details className="rounded-xl bg-surface px-3 py-2">
            <summary className="cursor-pointer">
              <span className="text-sm text-ink-muted">{t('lesson.why', { title: note.title })}</span>
              <HanziText className="block font-semibold">{note.pattern}</HanziText>
            </summary>
            <p className="mt-2 max-h-40 overflow-y-auto text-sm">{note.explanation}</p>
          </details>
        )}
        <button
          ref={continueRef}
          type="button"
          aria-describedby={praised ? `${praiseId} ${feedbackId}` : feedbackId}
          className={`raised min-h-11 w-full rounded-xl px-5 py-2.5 text-base font-semibold text-on-accent transition ${correct ? 'bg-success [--edge:var(--color-success-edge)] hover:bg-success/85' : 'bg-danger [--edge:var(--color-danger-edge)] hover:bg-danger/85'}`}
          onClick={onContinue}
        >
          {t('practice.continue')}
        </button>
      </div>
    </ActionBar>
  )
}
