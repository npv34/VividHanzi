import { t } from '../../../i18n/index.ts'
import { TONE_TEXT_CLASSES } from '../../dictionary/toneClasses.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { getSyllableTone, splitSyllables } from '../../../lib/tones.ts'

/** The tone of each syllable, named under the pinyin in its color ("Tone 1", "Neutral tone"), and the one it is said with when tone sandhi changes it; nothing without pinyin. */
export function ToneChips({ pinyin, spoken }: { pinyin: string; /** See spokenTones. */ spoken?: readonly (number | null)[] }) {
  const { toneColors } = useSettings().settings
  const tones = splitSyllables(pinyin).map(getSyllableTone)
  if (tones.length === 0 || tones.some((tone) => tone === undefined)) return null
  const said = spoken?.length === tones.length ? spoken : tones
  return (
    <ul className="flex flex-wrap justify-center gap-2" aria-label={t('lesson.tones')}>
      {tones.map((tone, i) => (
        <li key={i} className={`rounded-lg bg-paper px-2.5 py-1 text-sm ${toneColors ? TONE_TEXT_CLASSES[tone!] : 'text-ink-muted'}`}>
          {tone === 5 ? t('lesson.toneNeutral') : said[i] == null || said[i] === tone || said[i] === 5 ? t('lesson.toneN', { n: tone! }) : t('lesson.toneSaid', { n: tone!, said: said[i]! })}
        </li>
      ))}
    </ul>
  )
}

/** "Hide pinyin" / "Show pinyin" for this screen only (not a setting). */
export function PinyinToggle({ hidden, onToggle }: { hidden: boolean; onToggle: () => void }) {
  return (
    <button type="button" aria-pressed={hidden} onClick={onToggle} className="flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface px-3 text-base hover:bg-accent-soft">
      {t(hidden ? 'lesson.showPinyin' : 'lesson.hidePinyin')}
    </button>
  )
}
