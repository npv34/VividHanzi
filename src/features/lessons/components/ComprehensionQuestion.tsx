import { useState } from 'react'
import { Card } from '../../../components/ui/Card.tsx'
import { pickLocalized } from '../../content/localized.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { isChoiceCorrect } from '../exercises.ts'
import type { LessonExercise } from '../types.ts'
import { optionColumns } from '../../practice/choiceState.ts'
import { AnswerOptions } from './AnswerOptions.tsx'
import { LessonFeedback } from './LessonFeedback.tsx'

type Props = {
  exercise: Extract<LessonExercise, { type: 'comprehension' }>
  onAnswer: (correct: boolean) => void
}

/** A teacher's question about the lesson, with written options. */
export function ComprehensionQuestion({ exercise, onAnswer }: Props) {
  const [selected, setSelected] = useState<number>()
  const { meaningLanguage } = useSettings().settings
  const { question } = exercise
  const correct = selected !== undefined && isChoiceCorrect(exercise, selected)
  const text = (index: number) => pickLocalized(question.options[index], meaningLanguage)

  return (
    <Card className="flex flex-col gap-4">
      <h2 className="text-center text-xl font-medium">{pickLocalized(question.prompt, meaningLanguage)}</h2>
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
