import { useEffect, useState } from 'react'
import { shortMeaning } from '../../practice/choiceExercises.ts'
import { Card } from '../../../components/ui/Card.tsx'
import { MascotSays } from '../../../components/ui/Mascot.tsx'
import { t } from '../../../i18n/index.ts'
import type { Tone } from '../../../lib/tones.ts'
import { formatPinyin } from '../../dictionary/dictionary.ts'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import { ToneHanzi } from '../../dictionary/components/ToneHanzi.tsx'
import { TONE_TEXT_CLASSES } from '../../dictionary/toneClasses.ts'
import { useMeaning } from '../../meanings/meaningContext.ts'
import { canSpeak, speak } from '../../speech/speech.ts'
import { isChoiceCorrect } from '../exercises.ts'
import type { LessonExercise } from '../types.ts'
import { AnswerOptions } from './AnswerOptions.tsx'
import { QuestionHead } from '../../practice/components/QuestionHead.tsx'
import { LessonFeedback } from './LessonFeedback.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'

type Props = {
  exercise: Extract<LessonExercise, { type: 'listen-tones' }>
  onAnswer: (correct: boolean) => void
}

/** The tone's mark, as pinyin writes it over a vowel. */
const MARKS: Record<Tone, string> = { 1: 'ˉ', 2: 'ˊ', 3: 'ˇ', 4: 'ˋ', 5: '·' }
const toneName = (tone: Tone) => (tone === 5 ? t('lesson.toneNeutralShort') : String(tone))

/** '3-4' as the two tones, each in its color with its mark. */
function TonePair({ pair }: { pair: string }) {
  const [first, second] = pair.split('-').map(Number) as [Tone, Tone]
  return (
    <span className="flex items-center justify-center gap-3">
      <span className="sr-only">{t('lesson.tonePair', { first: toneName(first), second: toneName(second) })}</span>
      {[first, second].map((tone, index) => (
        <span key={index} aria-hidden className={`flex flex-col items-center leading-none font-semibold ${TONE_TEXT_CLASSES[tone]}`}>
          <span className="text-4xl">{MARKS[tone]}</span>
          <span className="text-base">{toneName(tone)}</span>
        </span>
      ))}
    </span>
  )
}

/** Hear a two-syllable word, pick its tones. */
export function ListenTonesQuestion({ exercise, onAnswer }: Props) {
  const [selected, setSelected] = useState<string>()
  const meanings = useMeaning()
  const { item, options } = exercise
  useEffect(() => {
    if (canSpeak('zh')) speak(item.entry.hanzi)
  }, [item])
  const correct = selected !== undefined && isChoiceCorrect(exercise, selected)

  return (
    <Card className="flex flex-col gap-4">
      <QuestionHead title={t('lesson.tonesQuestion')}>
        <MascotSays><SpeakButtons text={item.entry.hanzi} big /></MascotSays>
      </QuestionHead>
      <AnswerOptions
        options={options.map((option) => ({
          key: option,
          correct: isChoiceCorrect(exercise, option),
          content: <TonePair pair={option} />,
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
