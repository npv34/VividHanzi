import { useState } from 'react'
import { Card } from '../../../components/ui/Card.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { t } from '../../../i18n/index.ts'
import { pickLocalized } from '../../content/localized.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { isChoiceCorrect } from '../exercises.ts'
import type { LessonExercise } from '../types.ts'
import { optionColumns } from '../../practice/choiceState.ts'
import { AnswerOptions } from './AnswerOptions.tsx'
import { LessonFeedback } from './LessonFeedback.tsx'

type Props = {
  exercise: Extract<LessonExercise, { type: 'fill-blank' }>
  onAnswer: (correct: boolean) => void
}

/** A sentence with one word missing; pick the word. */
export function FillBlankQuestion({ exercise, onAnswer }: Props) {
  const [selected, setSelected] = useState<string>()
  const { meaningLanguage } = useSettings().settings
  const { sentence, options } = exercise
  const correct = selected !== undefined && isChoiceCorrect(exercise, selected)
  const full = sentence.words.map((word) => word.text).join('')
  const translation = pickLocalized(sentence.translation, meaningLanguage)

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-2 text-center">
        <h2 className="text-lg text-ink-muted">{t('lesson.fillQuestion')}</h2>
        <HanziText className="text-3xl leading-snug">
          {sentence.words.map((word, index) => (index === sentence.blank ? '＿＿' : word.text)).join('')}
        </HanziText>
        {translation && <p className="text-ink-muted">{translation}</p>}
      </div>
      <AnswerOptions
        options={options.map((option) => ({
          key: option,
          correct: isChoiceCorrect(exercise, option),
          content: <HanziText className="text-2xl">{option}</HanziText>,
          select: () => setSelected(option),
        }))}
        onContinue={() => onAnswer(correct)}
        columns={optionColumns(options)}
      />
      {selected !== undefined && (
        <LessonFeedback
          correct={correct}
          answer={<HanziText>{full}</HanziText>}
          translation={translation}
          speakText={full}
          onContinue={() => onAnswer(correct)}
        />
      )}
    </Card>
  )
}
