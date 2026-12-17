import { useId } from 'react'
import type { ReadingContent } from '../../../../src/features/content/reading.ts'
import { dialogueTurns } from '../../../../src/features/lessons/dialogueLayout.ts'
import { speakerRole } from '../../../../src/features/tts/clips.ts'
import { text } from '../../text.ts'

const t = text.course.lesson

/** A female or male voice for each speaker of the dialogue; unset ones alternate, female first. */
export function SpeakerVoices({ dialogue, onChange }: { dialogue: ReadingContent; onChange: (speakers: ReadingContent['speakers']) => void }) {
  const id = useId()
  const speakers = [...new Map(dialogueTurns(dialogue).filter((turn) => turn.speakerIndex >= 0).map((turn) => [turn.speakerName, turn])).values()]
  if (speakers.length === 0) return null
  const set = (name: string, value: string) => {
    const next = { ...dialogue.speakers }
    if (value === 'female' || value === 'male') next[name] = value
    else delete next[name]
    onChange(Object.keys(next).length > 0 ? next : undefined)
  }
  return (
    <fieldset className="flex flex-col gap-2 rounded-xl border border-line p-3">
      <legend className="px-1 font-medium">{t.speakerVoices}</legend>
      {speakers.map((turn, i) => {
        const chosen = dialogue.speakers?.[turn.speakerName]
        return (
          <div key={turn.speakerName} className="flex flex-wrap items-center gap-2">
            <label htmlFor={`${id}-${i}`} lang="zh-Hans" className="min-w-24 font-hanzi">
              {turn.speakerName}
            </label>
            <select id={`${id}-${i}`} value={chosen ?? ''} onChange={(event) => set(turn.speakerName, event.target.value)} className="rounded-xl border border-line bg-surface px-3 py-1.5">
              <option value="">{t.speakerAuto(speakerRole({ ...dialogue, speakers: {} }, turn) === 'female' ? t.voiceFemale : t.voiceMale)}</option>
              <option value="female">{t.voiceFemale}</option>
              <option value="male">{t.voiceMale}</option>
            </select>
          </div>
        )
      })}
      <p className="text-sm text-ink-muted">{t.speakerVoicesHint}</p>
    </fieldset>
  )
}
