import { useEffect, useState } from 'react'
import { Card } from '../../../components/ui/Card.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { MascotSays } from '../../../components/ui/Mascot.tsx'
import { t } from '../../../i18n/index.ts'
import { pickLocalized } from '../../content/localized.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { canSpeak, speak } from '../../speech/speech.ts'
import { isSentenceOrderCorrect } from '../exercises.ts'
import type { LessonExercise } from '../types.ts'
import { CheckBar } from '../../practice/components/ChoiceParts.tsx'
import { QuestionHead } from '../../practice/components/QuestionHead.tsx'
import { LessonFeedback } from './LessonFeedback.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'
import { textLanguage } from '../../../languages/script.ts'

type Props = {
  exercise: Extract<LessonExercise, { type: 'sentence-order' }>
  onAnswer: (correct: boolean) => void
}

const TILE = 'raised min-h-11 min-w-11 rounded-xl border-2 border-line bg-surface px-3 py-1 text-2xl hover:border-accent hover:bg-accent-soft disabled:opacity-60'

/** Tap tiles to put them on the answer line, tap again to take one back; "Check" grades. */
export function SentenceOrderQuestion({ exercise, onAnswer }: Props) {
  // Indexes into exercise.tiles, in answer order
  const [picked, setPicked] = useState<number[]>([])
  const [checked, setChecked] = useState(false)
  const { meaningLanguage } = useSettings().settings
  const { sentence, tiles, listen } = exercise
  const full = sentence.words.map((word) => word.text).join('')
  const translation = pickLocalized(sentence.translation, meaningLanguage)
  const correct = isSentenceOrderCorrect(exercise, picked.map((index) => tiles[index]!))
  useEffect(() => {
    if (listen && canSpeak(textLanguage(full))) speak(full)
  }, [listen, full])

  return (
    <Card className="flex flex-col gap-4">
      <QuestionHead title={t(listen ? 'lesson.orderListenQuestion' : 'lesson.orderQuestion')}>
        <MascotSays>{listen ? <SpeakButtons text={full} big /> : <p className="px-1 text-left text-xl">{translation}</p>}</MascotSays>
      </QuestionHead>
      <ul aria-label={t('lesson.yourAnswer')} className="flex min-h-28 flex-wrap content-start items-start gap-2 border-b-2 border-line pb-2">
        {picked.map((tileIndex) => (
          <li key={tileIndex}>
            <button type="button" className={TILE} disabled={checked} onClick={() => setPicked(picked.filter((i) => i !== tileIndex))}>
              <HanziText>{tiles[tileIndex]}</HanziText>
            </button>
          </li>
        ))}
      </ul>
      <ul aria-label={t('lesson.wordBank')} className="flex flex-wrap justify-center gap-2">
        {tiles.map((tile, tileIndex) =>
          picked.includes(tileIndex) ? (
            // Its place stays empty, so the others do not move under the finger
            <li key={tileIndex} aria-hidden="true" className="rounded-xl bg-line/60">
              <span className="invisible block min-h-11 min-w-11 border-2 px-3 py-1 text-2xl">
                <HanziText>{tile}</HanziText>
              </span>
            </li>
          ) : (
            <li key={tileIndex}>
              <button
                type="button"
                className={TILE}
                disabled={checked}
                onClick={() => {
                  setPicked([...picked, tileIndex])
                  // Each piece is heard as it is placed, as in a real sentence; one piece gives no order away
                  if (canSpeak(textLanguage(tile))) speak(tile)
                }}
              >
                <HanziText>{tile}</HanziText>
              </button>
            </li>
          ),
        )}
      </ul>
      {checked ? (
        <LessonFeedback
          correct={correct}
          answer={<HanziText>{full}</HanziText>}
          translation={translation}
          note={exercise.note}
          speakText={full}
          sentence
          onContinue={() => onAnswer(correct)}
        />
      ) : (
        <CheckBar disabled={picked.length === 0} onCheck={() => setChecked(true)} />
      )}
    </Card>
  )
}
