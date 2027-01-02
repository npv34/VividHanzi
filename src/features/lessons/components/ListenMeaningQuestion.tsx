import { useEffect, useState } from 'react'
import { Card } from '../../../components/ui/Card.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { MascotSays } from '../../../components/ui/Mascot.tsx'
import { t } from '../../../i18n/index.ts'
import { textLanguage } from '../../../languages/script.ts'
import { pickLocalized } from '../../content/localized.ts'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import { optionColumns } from '../../practice/choiceState.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { canSpeak, speak } from '../../speech/speech.ts'
import { isChoiceCorrect } from '../exercises.ts'
import { sentenceText } from '../studiedSentences.ts'
import type { LessonExercise } from '../types.ts'
import { AnswerOptions } from './AnswerOptions.tsx'
import { QuestionHead } from '../../practice/components/QuestionHead.tsx'
import { LessonFeedback } from './LessonFeedback.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'

type Props = {
  exercise: Extract<LessonExercise, { type: 'listen-meaning' }>
  onAnswer: (correct: boolean) => void
}

/** Hear a sentence, pick what it means; it is written only with the answer. */
export function ListenMeaningQuestion({ exercise, onAnswer }: Props) {
  const [selected, setSelected] = useState<number>()
  const { meaningLanguage } = useSettings().settings
  const { sentence } = exercise
  const full = sentenceText(sentence)
  const pinyin = sentence.words.flatMap((word) => word.pinyin ?? []).join(' ')
  const options = exercise.options.map((option) => pickLocalized(option, meaningLanguage))
  const correct = selected !== undefined && isChoiceCorrect(exercise, selected)
  useEffect(() => {
    if (canSpeak(textLanguage(full))) speak(full)
  }, [full])

  return (
    <Card className="flex flex-col gap-4">
      <QuestionHead title={t('lesson.meaningListenQuestion')}>
        <MascotSays><SpeakButtons text={full} big /></MascotSays>
      </QuestionHead>
      <AnswerOptions
        options={options.map((text, index) => ({
          key: String(index),
          correct: isChoiceCorrect(exercise, index),
          content: <span className="text-lg">{text}</span>,
          select: () => setSelected(index),
        }))}
        onContinue={() => onAnswer(correct)}
        columns={optionColumns(options)}
      />
      {selected !== undefined && (
        <LessonFeedback
          correct={correct}
          answer={
            <>
              <HanziText>{full}</HanziText>
              {pinyin && <PinyinText pinyin={pinyin} className="block text-base" />}
            </>
          }
          translation={pickLocalized(sentence.translation, meaningLanguage)}
          speakText={full}
          sentence
          onContinue={() => onAnswer(correct)}
        />
      )}
    </Card>
  )
}
