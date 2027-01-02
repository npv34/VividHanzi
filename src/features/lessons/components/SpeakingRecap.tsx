import { useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { Confetti } from '../../../components/ui/Confetti.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { Mascot } from '../../../components/ui/Mascot.tsx'
import { t } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import { redoOf } from '../../speech/pronunciation/redo.ts'
import { recapOf } from '../speakingRecap.ts'
import type { CheckedReading } from './SpeakStep.tsx'
import { SyllableDialog } from './SyllableDialog.tsx'

/** How a sentence of the session was read; the recording is that of the last time. */
export type SessionReading = Pick<CheckedReading, 'recording' | 'parts' | 'fixed'> & { sentence: LessonSentence; latest: CheckedReading['parts']; rightLater: boolean }

type Place = { sentence: number; index: number }

/** What a speaking session showed: how many sentences were right, how each tone went, and the characters to say again right here. */
export function SpeakingRecap({ readings }: { readings: readonly SessionReading[] }) {
  const [done, setDone] = useState<readonly Place[]>([])
  const [open, setOpen] = useState<Place>()
  // Closed without being put right: the others come first
  const [aside, setAside] = useState<readonly Place[]>([])
  const at = (places: readonly Place[], place: Place) => places.some(({ sentence, index }) => sentence === place.sentence && index === place.index)
  const recapWith = (done: readonly Place[]) =>
    recapOf(readings.map((reading, sentence) => ({ ...reading, fixed: [...new Set([...reading.fixed, ...done.flatMap((one) => (one.sentence === sentence ? [one.index] : []))])] })))
  // One that only makes sense inside its sentence is named, but not practised here
  const alone = ({ sentence, index }: Place) => redoOf(readings[sentence]!.sentence, index) !== null
  const nextOf = (again: readonly Place[], aside: readonly Place[]) => again.find((place) => alone(place) && !at(aside, place)) ?? again.find(alone)
  const { total, good, fixed, tones, again } = recapWith(done)
  const next = nextOf(again, aside)
  const reading = open && readings[open.sentence]!

  return (
    <div className="flex flex-col gap-4">
      <Confetti />
      <Mascot pose="party" className="mx-auto w-24" />
      <dl className="grid grid-cols-2 gap-3 text-center">
        <div className="anim-pop flex flex-col-reverse justify-end rounded-xl bg-success-soft px-2 py-3">
          <dt className="text-sm text-ink-muted">{t('speaking.good')}</dt>
          <dd className="text-2xl font-semibold">{`${good}/${total}`}</dd>
        </div>
        <div className="anim-pop flex flex-col-reverse justify-end rounded-xl bg-gold-soft px-2 py-3">
          <dt className="text-sm text-ink-muted">{t('speaking.fixed')}</dt>
          <dd className="text-2xl font-semibold">{fixed}</dd>
        </div>
      </dl>
      {tones.length > 0 && (
        <section>
          <h3 className="mb-2 font-medium">{t('speaking.tones')}</h3>
          <ul className="flex flex-col gap-2">
            {tones.map(({ tone, right, total }) => (
              <li key={tone} className="grid grid-cols-[5rem_1fr_3rem] items-center gap-3 text-sm">
                <span>{t('lesson.toneN', { n: tone })}</span>
                <span aria-hidden="true" className="h-3 overflow-hidden rounded-full bg-line">
                  <span className={`block h-full rounded-full ${right / total >= 0.7 ? 'bg-success' : 'bg-danger'}`} style={{ width: `${(right / total) * 100}%` }} />
                </span>
                <span className="text-right tabular-nums">{`${right}/${total}`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {again.length > 0 && (
        <section>
          <h3 className="mb-2 font-medium">{t('speaking.again')}</h3>
          <ul className="flex flex-wrap gap-2">
            {again.map(({ text, pinyin, ...place }) => (
              <li key={text}>
                <button
                  type="button"
                  disabled={!alone(place)}
                  onClick={() => setOpen(place)}
                  className="flex min-h-11 flex-col items-center rounded-xl bg-danger-soft px-4 py-2 enabled:hover:bg-accent-soft"
                >
                  {pinyin && <span className="text-sm">{pinyin}</span>}
                  <HanziText className="text-2xl">{text}</HanziText>
                </button>
              </li>
            ))}
          </ul>
          {next && (
            <Button variant="secondary" className="mt-3 w-full" onClick={() => setOpen({ sentence: next.sentence, index: next.index })}>
              {t('speaking.practise')}
            </Button>
          )}
        </section>
      )}
      {open && reading && (
        <SyllableDialog
          key={`${open.sentence}:${open.index}`}
          sentence={reading.sentence}
          recording={reading.recording}
          said={reading.latest}
          index={open.index}
          onFixed={(indexes) => {
            const now = [...done, ...indexes.filter((index) => !reading.latest[index]!.ok).map((index) => ({ sentence: open.sentence, index }))]
            setDone(now)
            setOpen(nextOf(recapWith(now).again, aside))
          }}
          // Never offered: only characters that can be said alone get here
          onSentence={() => setOpen(undefined)}
          onClose={() => {
            setAside([...aside, open])
            setOpen(undefined)
          }}
        />
      )}
    </div>
  )
}
