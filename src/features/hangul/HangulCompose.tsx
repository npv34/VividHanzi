import { useEffect, useState } from 'react'
import { Card } from '../../components/ui/Card.tsx'
import { HanziText } from '../../components/ui/HanziText.tsx'
import { MascotSays } from '../../components/ui/Mascot.tsx'
import { t } from '../../i18n/index.ts'
import { LessonFeedback } from '../lessons/components/LessonFeedback.tsx'
import { SpeakButtons } from '../lessons/components/SpeakButtons.tsx'
import { CheckBar } from '../practice/components/ChoiceParts.tsx'
import { QuestionHead } from '../practice/components/QuestionHead.tsx'
import { speak } from '../speech/speech.ts'
import { compose, latinOf, type HangulStep } from './hangul.ts'
import { letterText } from './groups.ts'

const TILE = 'flex min-h-16 min-w-16 items-center justify-center rounded-2xl border-2 px-3 text-3xl'

/** Tap letters in the order they are written: the syllable takes shape as they come. */
export function HangulCompose({ step, onAnswer }: { step: Extract<HangulStep, { kind: 'compose' }>; onAnswer: (correct: boolean) => void }) {
  const { answer, parts, tiles, heard } = step
  // Places in `tiles`: a letter can be there twice (각)
  const [picked, setPicked] = useState<number[]>([])
  const [checked, setChecked] = useState(false)
  useEffect(() => {
    if (heard) speak(answer)
  }, [heard, answer])
  const made = compose(picked.map((at) => tiles[at]!))
  const correct = made === answer
  return (
    <Card className="flex flex-col gap-4">
      <QuestionHead title={t(heard ? 'hangul.composeHeard' : 'hangul.compose')}>{heard ? <MascotSays><SpeakButtons text={answer} big /></MascotSays> : <p className="text-5xl font-semibold">{latinOf(answer)}</p>}</QuestionHead>
      <p role="status" aria-label={t('lesson.yourAnswer')} className="mx-auto flex min-h-28 min-w-28 items-center justify-center rounded-2xl border-2 border-dashed border-line px-4">
        <HanziText className="text-7xl">{made}</HanziText>
      </p>
      <ul aria-label={t('hangul.tiles')} className="flex flex-wrap justify-center gap-3">
        {tiles.map((tile, at) => {
          const used = picked.includes(at)
          return (
            <li key={at}>
              <button
                type="button"
                aria-pressed={used}
                disabled={checked || (!used && picked.length === parts.length)}
                onClick={() => setPicked(used ? picked.filter((one) => one !== at) : [...picked, at])}
                className={`${TILE} ${used ? 'border-accent bg-accent-soft' : 'raised border-line bg-surface hover:border-accent disabled:opacity-60'}`}
              >
                <HanziText>{letterText(tile)}</HanziText>
              </button>
            </li>
          )
        })}
      </ul>
      {checked ? (
        <LessonFeedback
          correct={correct}
          answer={
            <>
              <HanziText>{answer}</HanziText> {latinOf(answer)} <span className="text-ink-muted">= {parts.map(letterText).join(' + ')}</span>
            </>
          }
          speakText={answer}
          onContinue={() => onAnswer(correct)}
        />
      ) : (
        <CheckBar disabled={picked.length < parts.length} onCheck={() => setChecked(true)} />
      )}
    </Card>
  )
}
