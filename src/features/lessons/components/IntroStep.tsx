import { useEffect, useMemo } from 'react'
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
import { canRecord } from '../../speech/recorder.ts'
import { useVoiceRecording } from '../../speech/useVoiceRecording.ts'
import type { LessonSentence } from '../../content/course.ts'
import { RecordButton, RecordStatus } from './RecordButton.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'
import { ToneCheck } from './ToneCheck.tsx'

/** A new word: big hanzi, pinyin, meaning, and (for a single character) its strokes. Reads itself once; the learner may read it back and get a tone check. */
export function IntroStep({ item, onContinue }: { item: StudyItem; onContinue: () => void }) {
  const meanings = useMeaning()
  const { autoSpeak } = useSettings().settings
  const { entry } = item
  const { phase, micBlocked, blob, record, stop } = useVoiceRecording()
  // The word as a one-word sentence to score; a character with several readings uses its first
  const sentence = useMemo<LessonSentence>(
    () => ({ words: [{ text: entry.hanzi, pinyin: typeof entry.pinyin === 'string' ? entry.pinyin : entry.pinyin[0] }], translation: { vi: '' } }),
    [entry],
  )
  useEffect(() => {
    if (autoSpeak && canSpeak()) speak(entry.hanzi)
  }, [autoSpeak, entry.hanzi])

  return (
    <Card className="flex flex-col items-center gap-4 text-center">
      <WordImage hanzi={entry.hanzi} />
      <ToneHanzi entry={entry} className="text-6xl leading-tight sm:text-8xl" />
      <PinyinText pinyin={formatPinyin(entry)} className="text-2xl text-accent-strong" />
      <p className="text-xl">{meanings(item).text}</p>
      <div className="flex items-center gap-3">
        <SpeakButtons text={entry.hanzi} />
        {canRecord() && <RecordButton small phase={phase} onRecord={() => void record()} onStop={() => void stop()} />}
      </div>
      <RecordStatus phase={phase} micBlocked={micBlocked} />
      {/* Only once the learner has tried: no download offer on every new word */}
      {blob && <ToneCheck word sentence={sentence} recording={blob} />}
      {item.kind === 'character' && <StrokeOrder hanzi={entry.hanzi} hasLocalCopy={item.entry.hskLevel !== undefined} />}
      <ActionBar>
        <Button className="min-h-11 w-full" onClick={onContinue}>
          {t('practice.continue')}
        </Button>
      </ActionBar>
    </Card>
  )
}
