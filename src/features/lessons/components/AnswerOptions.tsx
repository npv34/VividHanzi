import type { ReactNode } from 'react'
import { t } from '../../../i18n/index.ts'
import { getOptionState } from '../../practice/choiceState.ts'
import { CheckBar, OptionButton } from '../../practice/components/ChoiceParts.tsx'
import { useCheckedChoice } from '../../practice/components/useCheckedChoice.ts'

export type AnswerOption = {
  key: string
  correct: boolean
  content: ReactNode
  /** Grades this option; called on "Check". */
  select: () => void
}

/**
 * The option list shared by the lesson's choice questions: pick (a tap or
 * keys 1-4), then "Check" in the bottom bar (or Enter) grades; after that
 * Enter or Space continue. The question shows its feedback once an option's
 * `select` has been called.
 */
export function AnswerOptions({ options, columns, onContinue }: { options: AnswerOption[]; columns: string; onContinue: () => void }) {
  const choice = useCheckedChoice(options.length, (index) => options[index]?.select(), onContinue)
  return (
    <>
      <ul aria-label={t('practice.choice.options')} className={`grid gap-3 ${columns}`}>
        {options.map((option, index) => (
          <li key={option.key}>
            <OptionButton
              shortcut={String(index + 1)}
              state={getOptionState(choice.checked, option.correct, index === choice.selected)}
              disabled={choice.checked}
              onSelect={() => choice.select(index)}
              onEnter={() => {
                choice.select(index)
                choice.check()
              }}
            >
              {option.content}
            </OptionButton>
          </li>
        ))}
      </ul>
      {!choice.checked && <CheckBar disabled={choice.selected === null} onCheck={choice.check} />}
    </>
  )
}
