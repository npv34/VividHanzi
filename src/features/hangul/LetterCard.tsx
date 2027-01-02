import { HanziText } from '../../components/ui/HanziText.tsx'
import { pickLocalized } from '../content/localized.ts'
import { StrokeOrder } from '../dictionary/components/StrokeOrder.tsx'
import { SpeakButtons } from '../lessons/components/SpeakButtons.tsx'
import { useMeaningLanguage } from '../settings/settingsContext.ts'
import { t } from '../../i18n/index.ts'
import { isFinal, letterText } from './groups.ts'
import { latinOf, LETTERS } from './hangul.ts'

/** One letter: how it looks, how it is said, a syllable to hear it in, and how it is written. */
export function LetterCard({ letter }: { letter: string }) {
  const language = useMeaningLanguage()
  const { hint, example } = LETTERS[letter]!
  const final = isFinal(letter)
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <HanziText className="text-8xl leading-tight">{final ? example : letter}</HanziText>
      {final && <p className="font-semibold">{t('hangul.finalLetter', { letter: letterText(letter) })}</p>}
      <p className="text-2xl font-semibold text-accent-strong">{latinOf(letter)}</p>
      <p>{pickLocalized(hint, language)}</p>
      {!final && <p className="text-ink-muted">
        {t('hangul.example')} <HanziText className="text-xl text-ink">{example}</HanziText> ({latinOf(example)})
      </p>}
      <SpeakButtons text={example} />
      <StrokeOrder hanzi={final ? example : letter} hasLocalCopy centered />
    </div>
  )
}
