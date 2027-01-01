import type { ReactNode } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { Kbd } from '../../../components/ui/Kbd.tsx'
import { t } from '../../../i18n/index.ts'
import { formatPinyin, type Dictionary } from '../../dictionary/dictionary.ts'
import { getStudyItemId, type StudyItem } from '../../dictionary/studyItem.ts'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import { ToneHanzi } from '../../dictionary/components/ToneHanzi.tsx'
import { useMeaning } from '../../meanings/meaningContext.ts'
import { useMeaningLanguage } from '../../settings/settingsContext.ts'
import { dictionaryLanguage, meaningText } from '../choiceExercises.ts'
import type { OptionState } from '../choiceState.ts'
import { LessonFeedback } from '../../lessons/components/LessonFeedback.tsx'
import { ActionBar } from './ActionBar.tsx'
import { LessonExample } from '../../lessons/components/LessonExample.tsx'
import { LookUpButtons } from './LookUpButtons.tsx'

/**
 * Pieces shared by the multiple-choice questions (ChoiceQuestion and
 * ToneQuestion): the option buttons and the feedback after answering. The
 * logic they share is in choiceState.ts.
 */

const OPTION_STATE_CLASSES: Record<OptionState, string> = {
  idle: 'border-line bg-surface hover:border-accent hover:bg-accent-soft',
  selected: 'border-accent bg-accent-soft [--edge:var(--color-accent)]',
  correct: 'anim-hop border-success bg-success-soft',
  wrong: 'anim-shake border-danger bg-danger-soft',
  other: 'border-line bg-surface text-ink-muted',
}

type OptionButtonProps = {
  /** Key that picks this option. */
  shortcut: string
  state: OptionState
  disabled: boolean
  onSelect: () => void
  /** Enter on the focused option: pick it and check (the browser would only click it again). */
  onEnter: () => void
  children: ReactNode
}

export function OptionButton({ shortcut, state, disabled, onSelect, onEnter, children }: OptionButtonProps) {
  return (
    <button
      type="button"
      aria-keyshortcuts={shortcut}
      // Picked but not checked yet
      aria-pressed={disabled ? undefined : state === 'selected'}
      disabled={disabled}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.repeat) return
        event.preventDefault()
        onEnter()
      }}
      className={`raised relative flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border-2 px-4 py-2 text-center transition ${OPTION_STATE_CLASSES[state]}`}
    >
      {!disabled && (
        <span className="absolute top-1.5 left-2">
          <Kbd>{shortcut}</Kbd>
        </span>
      )}
      {children}
      {/* Color is not enough for everyone: also a symbol and a text for screen readers */}
      {state === 'correct' && <OptionMark symbol="✓" label={t('practice.choice.correctOption')} />}
      {state === 'wrong' && <OptionMark symbol="✗" label={t('practice.choice.yourOption')} />}
    </button>
  )
}

function OptionMark({ symbol, label }: { symbol: string; label: string }) {
  return (
    <>
      {/* Without this space, the screen reader would run the text together: "two(correct answer)" */}
      {' '}
      <span aria-hidden="true" className="font-semibold">
        {symbol}
      </span>
      <span className="sr-only">({label})</span>
    </>
  )
}

/** "Check" in the bottom bar, dimmed until an option is picked. */
export function CheckBar({ disabled, onCheck }: { disabled: boolean; onCheck: () => void }) {
  return (
    <ActionBar>
      <Button className="min-h-11 w-full" disabled={disabled} onClick={onCheck}>
        {t('practice.check')}
      </Button>
    </ActionBar>
  )
}

type AnswerFeedbackProps = {
  item: StudyItem
  /** Where the meaning of the question's items comes from; the dictionary by default. */
  meaningSource?: 'set' | 'dictionary'
  isCorrect: boolean
  dictionary: Dictionary
  onLookUp: (item: StudyItem) => void
  onContinue: () => void
  /** The other words of the question (matching), listed with their answers too. */
  otherItems?: readonly StudyItem[]
}

/**
 * Shown once answered. The short part (right or wrong, the answer on one
 * line, "Continue" with focus) goes to the bottom bar; the details (the
 * answer in full, look-up buttons, the other words) stay under the question.
 */
export function AnswerFeedback({ item, meaningSource = 'dictionary', isCorrect, dictionary, onLookUp, onContinue, otherItems = [] }: AnswerFeedbackProps) {
  const meanings = useMeaning()
  const language = dictionaryLanguage([item, ...otherItems], useMeaningLanguage())

  return (
    <div className="flex flex-col items-center gap-4 border-t border-line pt-4 text-center">
      {/* The {' '} separate the words when read aloud; the visual gap comes from gap */}
      <p className="flex flex-wrap items-baseline justify-center gap-x-3 gap-y-1">
        <ToneHanzi entry={item.entry} className="text-2xl" />{' '}
        <PinyinText pinyin={formatPinyin(item.entry)} className="text-accent-strong" />{' '}
        <span className="text-ink-muted">{meaningText(item, meaningSource, meanings, language)}</span>
      </p>
      <LessonExample item={item} />
      <LookUpButtons item={item} dictionary={dictionary} onLookUp={onLookUp} />
      {otherItems.length > 0 && (
        <div className="w-full border-t border-line pt-4">
          <h3 className="mb-2 text-sm text-ink-muted">{t('practice.otherWords')}</h3>
          <ul className="flex flex-col gap-2">
            {otherItems.map((other) => (
              <li key={getStudyItemId(other)}>
                {/* Tapping a word opens it in the dictionary, like the look-up buttons */}
                <button
                  type="button"
                  onClick={() => onLookUp(other)}
                  aria-label={t('practice.lookUpItem', { hanzi: other.entry.hanzi })}
                  className="flex w-full flex-wrap items-baseline justify-center gap-x-3 gap-y-1 rounded-lg bg-paper px-3 py-2 hover:bg-accent-soft"
                >
                  <ToneHanzi entry={other.entry} className="text-xl" />{' '}
                  <PinyinText pinyin={formatPinyin(other.entry)} className="text-accent-strong" />{' '}
                  <span className="text-ink-muted">{meaningText(other, meaningSource, meanings, language)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <LessonFeedback
        correct={isCorrect}
        answer={
          <>
            <ToneHanzi entry={item.entry} /> <PinyinText pinyin={formatPinyin(item.entry)} />
          </>
        }
        translation={meaningText(item, meaningSource, meanings, language)}
        speakText={item.entry.hanzi}
        onContinue={onContinue}
      />
    </div>
  )
}
