import { useEffect, useState } from 'react'
import { shortMeaning } from '../../practice/choiceExercises.ts'
import { Card } from '../../../components/ui/Card.tsx'
import { MascotSays } from '../../../components/ui/Mascot.tsx'
import { t } from '../../../i18n/index.ts'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import { ToneHanzi } from '../../dictionary/components/ToneHanzi.tsx'
import { getStudyItemId, type StudyItem } from '../../dictionary/studyItem.ts'
import { formatPinyin } from '../../dictionary/dictionary.ts'
import { useMeaning } from '../../meanings/meaningContext.ts'
import { optionColumns } from '../../practice/choiceState.ts'
import { AnswerOptions } from './AnswerOptions.tsx'
import { QuestionHead } from '../../practice/components/QuestionHead.tsx'
import { LessonFeedback } from './LessonFeedback.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'
import { canSpeak, speak } from '../../speech/speech.ts'
import { isChoiceCorrect } from '../exercises.ts'
import type { LessonExercise } from '../types.ts'
import { textLanguage } from '../../../languages/script.ts'

type Props = {
  exercise: Extract<LessonExercise, { type: 'listen-choice' }>
  onAnswer: (correct: boolean) => void
}

/** Hear a word, pick its hanzi. */
export function ListenChoiceQuestion({ exercise, onAnswer }: Props) {
  const [selected, setSelected] = useState<StudyItem>()
  const meanings = useMeaning()
  const { item, options } = exercise
  useEffect(() => {
    if (canSpeak(textLanguage(item.entry.hanzi))) speak(item.entry.hanzi)
  }, [item])
  const correct = selected !== undefined && isChoiceCorrect(exercise, selected)

  return (
    <Card className="flex flex-col gap-4">
      <QuestionHead title={t('lesson.listenQuestion')}>
        <MascotSays><SpeakButtons text={item.entry.hanzi} big /></MascotSays>
      </QuestionHead>
      <AnswerOptions
        options={options.map((option) => ({
          key: getStudyItemId(option),
          correct: isChoiceCorrect(exercise, option),
          content: <ToneHanzi entry={option.entry} showTones={selected !== undefined} className="text-3xl" />,
          select: () => setSelected(option),
        }))}
        onContinue={() => onAnswer(correct)}
        columns={optionColumns(options.map((option) => option.entry.hanzi))}
      />
      {selected && (
        <LessonFeedback
          correct={correct}
          answer={
            <>
              <ToneHanzi entry={item.entry} /> <PinyinText pinyin={formatPinyin(item.entry)} /> <span className="text-ink-muted">{shortMeaning(item, meanings)}</span>
            </>
          }
          speakText={item.entry.hanzi}
          onContinue={() => onAnswer(correct)}
        />
      )}
    </Card>
  )
}
