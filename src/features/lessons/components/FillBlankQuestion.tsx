import { useState } from 'react'
import { Card } from '../../../components/ui/Card.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { t } from '../../../i18n/index.ts'
import { pickLocalized } from '../../content/localized.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { isChoiceCorrect } from '../exercises.ts'
import type { LessonExercise } from '../types.ts'
import { optionColumns } from '../../practice/choiceState.ts'
import { WordButton } from '../../readings/components/ReadingView.tsx'
import { AnswerOptions } from './AnswerOptions.tsx'
import { QuestionHead } from '../../practice/components/QuestionHead.tsx'
import { LessonFeedback } from './LessonFeedback.tsx'
import { WordMeaning } from './WordMeaning.tsx'

type Props = {
  exercise: Extract<LessonExercise, { type: 'fill-blank' }>
  onAnswer: (correct: boolean) => void
}

const BLANK = '＿＿'

/** A sentence with one word missing; pick the word. The others can be tapped for their meaning. */
export function FillBlankQuestion({ exercise, onAnswer }: Props) {
  const [selected, setSelected] = useState<string>()
  const { meaningLanguage } = useSettings().settings
  const { sentence, options } = exercise
  const correct = selected !== undefined && isChoiceCorrect(exercise, selected)
  const full = sentence.words.map((word) => word.text).join('')
  const translation = pickLocalized(sentence.translation, meaningLanguage)
  const [tapped, setTapped] = useState<number>()
  // Korean words have no reading to look them up by
  const canTap = sentence.words.some((word) => word.pinyin)

  return (
    <Card className="flex flex-col gap-4">
      <QuestionHead title={t('lesson.fillQuestion')}>
        <HanziText className="text-3xl leading-snug">
          {canTap
            ? sentence.words.map((word, index) =>
                index === sentence.blank || !word.pinyin ? (
                  <span key={index}>{index === sentence.blank ? BLANK : word.text}</span>
                ) : (
                  <WordButton key={index} word={{ text: word.text, pinyin: word.pinyin }} level={undefined} active={tapped === index} showPinyin={tapped === index} onSelect={() => setTapped(tapped === index ? undefined : index)} />
                ),
              )
            : sentence.words.map((word, index) => (index === sentence.blank ? BLANK : word.text)).join('')}
        </HanziText>
        {translation && <p className="text-ink-muted">{translation}</p>}
      </QuestionHead>
      {tapped !== undefined && <WordMeaning sentence={sentence} index={tapped} onClose={() => setTapped(undefined)} />}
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
          note={exercise.note}
          speakText={full}
          sentence
          onContinue={() => onAnswer(correct)}
        />
      )}
    </Card>
  )
}
