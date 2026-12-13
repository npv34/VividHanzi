import { useEffect, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { t } from '../../../i18n/index.ts'
import { pickLocalized } from '../../content/localized.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { canSpeak, speak } from '../../speech/speech.ts'
import { isSentenceOrderCorrect } from '../exercises.ts'
import type { LessonExercise } from '../types.ts'
import { LessonFeedback } from './LessonFeedback.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'

type Props = {
  exercise: Extract<LessonExercise, { type: 'sentence-order' }>
  onAnswer: (correct: boolean) => void
}

const TILE = 'min-h-11 min-w-11 rounded-xl border-2 border-line bg-surface px-3 py-1 text-2xl hover:border-accent hover:bg-accent-soft disabled:opacity-60'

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
    if (listen && canSpeak()) speak(full)
  }, [listen, full])

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-3 text-center">
        <h2 className="text-lg text-ink-muted">{t(listen ? 'lesson.orderListenQuestion' : 'lesson.orderQuestion')}</h2>
        {listen ? <SpeakButtons text={full} /> : <p className="text-xl">{translation}</p>}
      </div>
      <ul aria-label={t('lesson.yourAnswer')} className="flex min-h-16 flex-wrap items-center gap-2 border-b-2 border-line pb-2">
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
          picked.includes(tileIndex) ? null : (
            <li key={tileIndex}>
              <button
                type="button"
                className={TILE}
                disabled={checked}
                onClick={() => {
                  setPicked([...picked, tileIndex])
                  // Each piece is heard as it is placed, as in a real sentence; one piece gives no order away
                  if (canSpeak()) speak(tile)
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
          speakText={full}
          onContinue={() => onAnswer(correct)}
        />
      ) : (
        <ActionBar>
          <Button className="min-h-11 w-full" disabled={picked.length === 0} onClick={() => setChecked(true)}>
            {t('lesson.check')}
          </Button>
        </ActionBar>
      )}
    </Card>
  )
}
