import { use } from 'react'
import { getSyllableTone, toToneNumbers } from '../../../lib/tones.ts'
import { SettingsContext } from '../../settings/settingsContext.ts'
import { TONE_TEXT_CLASSES } from '../toneClasses.ts'

type PinyinTextProps = {
  pinyin: string
  className?: string
  /** `false` where the color would give the answer away or mix with the right and wrong colors: answer options. */
  showTones?: boolean
}

/**
 * Pinyin with tone marks, each syllable in the color of its tone like the
 * hanzi (ToneHanzi), and, if the user has turned it on in Settings,
 * also with numbers: "nǐ hǎo (ni3 hao3)". Numbers are the alternative to colors
 * for those who can't easily tell them apart. What isn't a syllable keeps the text color.
 */
export function PinyinText({ pinyin, className = '', showTones = true }: PinyinTextProps) {
  // Not useSettings(): the admin's previews have no SettingsProvider
  const settings = use(SettingsContext)?.settings
  // Korean has no pinyin: nothing to show, not even the brackets of the numbers
  if (pinyin.trim() === '') return null
  return (
    <span className={className}>
      {showTones && (settings?.toneColors ?? true) ? <TonePinyin pinyin={pinyin} /> : pinyin}
      {settings?.toneNumbers && <span className="text-ink-muted"> ({toToneNumbers(pinyin)})</span>}
    </span>
  )
}

/** Each syllable in its color; spaces, commas and the like stay between them ("zhe, zháo"). */
function TonePinyin({ pinyin }: { pinyin: string }) {
  return pinyin.split(/([\p{L}\p{M}]+)/u).map((part, index) => {
    const tone = getSyllableTone(part)
    return tone === undefined ? (
      part
    ) : (
      <span key={index} className={TONE_TEXT_CLASSES[tone]}>
        {part}
      </span>
    )
  })
}
