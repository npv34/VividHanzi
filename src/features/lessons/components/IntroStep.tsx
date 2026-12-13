import { useEffect } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { t } from '../../../i18n/index.ts'
import { StrokeOrder } from '../../dictionary/components/StrokeOrder.tsx'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import { WordImage } from '../../dictionary/components/WordImage.tsx'
import { ToneHanzi } from '../../dictionary/components/ToneHanzi.tsx'
import { formatPinyin } from '../../dictionary/dictionary.ts'
import type { StudyItem } from '../../dictionary/studyItem.ts'
import { useMeaning } from '../../meanings/meaningContext.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { canSpeak, speak } from '../../speech/speech.ts'
import { SpeakButtons } from './SpeakButtons.tsx'

/** A new word: big hanzi, pinyin, meaning, and (for a single character) its strokes. Reads itself once. */
export function IntroStep({ item, onContinue }: { item: StudyItem; onContinue: () => void }) {
  const meanings = useMeaning()
  const { autoSpeak } = useSettings().settings
  const { entry } = item
  useEffect(() => {
    if (autoSpeak && canSpeak()) speak(entry.hanzi)
  }, [autoSpeak, entry.hanzi])

  return (
    <Card className="flex flex-col items-center gap-4 text-center">
      <WordImage hanzi={entry.hanzi} />
      <ToneHanzi entry={entry} className="text-7xl leading-tight sm:text-8xl" />
      <PinyinText pinyin={formatPinyin(entry)} className="text-2xl text-accent-strong" />
      <p className="text-xl">{meanings(item).text}</p>
      <SpeakButtons text={entry.hanzi} />
      {item.kind === 'character' && <StrokeOrder hanzi={entry.hanzi} hasLocalCopy={item.entry.hskLevel !== undefined} />}
      <ActionBar>
        <Button className="min-h-11 w-full" onClick={onContinue}>
          {t('practice.continue')}
        </Button>
      </ActionBar>
    </Card>
  )
}
