import { useEffect, useState } from 'react'
import { Card } from '../../components/ui/Card.tsx'
import { HanziText } from '../../components/ui/HanziText.tsx'
import { t } from '../../i18n/index.ts'
import { LessonFeedback } from '../lessons/components/LessonFeedback.tsx'
import { PairButton, type PairState } from '../practice/components/MatchQuestion.tsx'
import { QuestionTitle } from '../practice/components/QuestionHead.tsx'
import { useSessionShortcuts } from '../practice/shortcuts.ts'
import { canSpeak, speak } from '../speech/speech.ts'
import { latinOf, LETTERS, type HangulStep } from './hangul.ts'

const WRONG_PAIR_MS = 700

type Side = 'letter' | 'sound'

/** Pair each letter with its sound; a letter that was part of a wrong pair counts as missed. */
export function HangulMatch({ step, onAnswer }: { step: Extract<HangulStep, { kind: 'match' }>; onAnswer: (missed: string[]) => void }) {
  const { letters, sounds } = step
  const [matched, setMatched] = useState<readonly string[]>([])
  const [picked, setPicked] = useState<Partial<Record<Side, string>>>({})
  const [wrong, setWrong] = useState<Record<Side, string>>()
  const [missed, setMissed] = useState<readonly string[]>([])
  const finished = matched.length === letters.length
  useEffect(() => {
    if (!wrong) return
    const timer = setTimeout(() => setWrong(undefined), WRONG_PAIR_MS)
    return () => clearTimeout(timer)
  }, [wrong])

  const pick = (side: Side, letter: string) => {
    if (wrong || matched.includes(letter)) return
    if (side === 'letter' && canSpeak('ko')) speak(LETTERS[letter]!.example)
    const pair = { ...picked, [side]: letter }
    if (pair.letter === undefined || pair.sound === undefined) return setPicked(pair)
    setPicked({})
    if (pair.letter === pair.sound) return setMatched([...matched, letter])
    setWrong({ letter: pair.letter, sound: pair.sound })
    setMissed([...new Set([...missed, pair.letter, pair.sound])])
  }
  const next = () => onAnswer([...missed])
  useSessionShortcuts(
    finished
      ? { Enter: next, ' ': next }
      : Object.fromEntries([...letters.map((letter, at) => [String(at + 1), () => pick('letter', letter)]), ...sounds.map((letter, at) => [String(at + 1 + letters.length), () => pick('sound', letter)])]),
  )
  const stateOf = (side: Side, letter: string): PairState =>
    matched.includes(letter) ? 'matched' : wrong?.[side] === letter ? 'wrong' : picked[side] === letter ? 'selected' : 'idle'
  const column = (side: Side, list: readonly string[], first: number) => (
    <ul aria-label={t(side === 'letter' ? 'hangul.lettersSide' : 'hangul.soundsSide')} className="flex flex-col gap-3">
      {list.map((letter, at) => (
        <li key={letter}>
          <PairButton shortcut={String(first + at)} state={stateOf(side, letter)} onSelect={() => pick(side, letter)}>
            {side === 'letter' ? <HanziText className="text-4xl">{letter}</HanziText> : <span className="text-2xl">{latinOf(letter)}</span>}
          </PairButton>
        </li>
      ))}
    </ul>
  )
  return (
    <Card className="flex flex-col gap-6">
      <QuestionTitle>{t('hangul.match')}</QuestionTitle>
      <div className="grid grid-cols-2 gap-3">
        {column('letter', letters, 1)}
        {column('sound', sounds, letters.length + 1)}
      </div>
      {finished && (
        <LessonFeedback
          correct={missed.length === 0}
          title={missed.length > 0 ? t('hangul.matchedWithMistakes') : undefined}
          labelAnswer={false}
          answer={letters.map((letter) => (
            <span key={letter} className="mr-4 inline-block">
              <HanziText>{letter}</HanziText> {latinOf(letter)}
            </span>
          ))}
          onContinue={next}
        />
      )}
    </Card>
  )
}
