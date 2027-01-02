import { useEffect, useState } from 'react'
import { shortMeaning } from '../../practice/choiceExercises.ts'
import { Card } from '../../../components/ui/Card.tsx'
import { t } from '../../../i18n/index.ts'
import { WordImage } from '../../dictionary/components/WordImage.tsx'
import { ToneHanzi } from '../../dictionary/components/ToneHanzi.tsx'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import { formatPinyin } from '../../dictionary/dictionary.ts'
import { getStudyItemId, type StudyItem } from '../../dictionary/studyItem.ts'
import { useMeaning } from '../../meanings/meaningContext.ts'
import { canSpeak, speak } from '../../speech/speech.ts'
import { isChoiceCorrect } from '../exercises.ts'
import type { LessonExercise } from '../types.ts'
import { AnswerOptions } from './AnswerOptions.tsx'
import { QuestionHead } from '../../practice/components/QuestionHead.tsx'
import { LessonFeedback } from './LessonFeedback.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'
import { textLanguage } from '../../../languages/script.ts'

type Props = {
  exercise: Extract<LessonExercise, { type: 'picture-choice' }>
  onAnswer: (correct: boolean) => void
}

/** See a word, pick its picture. Each picture is named by its meaning for screen readers. */
export function PictureChoiceQuestion({ exercise, onAnswer }: Props) {
  const [selected, setSelected] = useState<StudyItem>()
  const meanings = useMeaning()
  const { item, options } = exercise
  useEffect(() => {
    if (canSpeak(textLanguage(item.entry.hanzi))) speak(item.entry.hanzi)
  }, [item])
  const correct = selected !== undefined && isChoiceCorrect(exercise, selected)

  return (
    <Card className="flex flex-col gap-4">
      <QuestionHead title={t('lesson.pictureQuestion')}>
        <ToneHanzi entry={item.entry} showTones={false} className="text-5xl" />
        <PinyinText pinyin={formatPinyin(item.entry)} className="text-xl text-accent-strong" />
        <SpeakButtons text={item.entry.hanzi} />
      </QuestionHead>
      <AnswerOptions
        options={options.map((option) => ({
          key: getStudyItemId(option),
          correct: isChoiceCorrect(exercise, option),
          content: (
            <>
              <WordImage hanzi={option.entry.hanzi} className="size-[72px] sm:size-24" />
              <span className="sr-only">{meanings(option).text}</span>
            </>
          ),
          select: () => setSelected(option),
        }))}
        onContinue={() => onAnswer(correct)}
        columns="grid-cols-2"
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
