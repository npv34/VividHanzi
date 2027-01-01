import { useState } from 'react'
import { Card } from '../../../components/ui/Card.tsx'
import { t } from '../../../i18n/index.ts'
import { pickLocalized } from '../../content/localized.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { isChoiceCorrect } from '../exercises.ts'
import type { LessonExercise } from '../types.ts'
import { optionColumns } from '../../practice/choiceState.ts'
import { QuestionTitle } from '../../practice/components/QuestionHead.tsx'
import { AnswerOptions } from './AnswerOptions.tsx'
import { DialogueView } from './DialogueView.tsx'
import { LessonFeedback } from './LessonFeedback.tsx'

type Props = {
  exercise: Extract<LessonExercise, { type: 'comprehension' }>
  onAnswer: (correct: boolean) => void
}

/** A teacher's question about the lesson, with written options. */
export function ComprehensionQuestion({ exercise, onAnswer }: Props) {
  const [selected, setSelected] = useState<number>()
  const [dialogueOpen, setDialogueOpen] = useState(false)
  const { meaningLanguage } = useSettings().settings
  const { question } = exercise
  const correct = selected !== undefined && isChoiceCorrect(exercise, selected)
  const text = (index: number) => pickLocalized(question.options[index], meaningLanguage)

  return (
    <Card className="flex flex-col gap-6">
      <QuestionTitle>{pickLocalized(question.prompt, meaningLanguage)}</QuestionTitle>
      {exercise.dialogue && (
        <details onToggle={(event) => setDialogueOpen(event.currentTarget.open)}>
          <summary className="cursor-pointer py-2.5 text-accent-strong">{t('review.dialogue')}</summary>
          {/* Folding it stops the voice */}
          {dialogueOpen && <DialogueView content={exercise.dialogue} allLines />}
        </details>
      )}
      <AnswerOptions
        options={question.options.map((_, index) => ({
          key: String(index),
          correct: isChoiceCorrect(exercise, index),
          content: <span className="text-lg">{text(index)}</span>,
          select: () => setSelected(index),
        }))}
        onContinue={() => onAnswer(correct)}
        columns={optionColumns(question.options.map((_, index) => text(index)))}
      />
      {selected !== undefined && <LessonFeedback correct={correct} answer={text(question.answer)} onContinue={() => onAnswer(correct)} />}
    </Card>
  )
}
