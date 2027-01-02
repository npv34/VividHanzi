import { useEffect, useMemo, useState } from 'react'
import { shortMeaning } from '../../practice/choiceExercises.ts'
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
import type { LessonSentence } from '../../content/course.ts'
import { getSyllableTone } from '../../../lib/tones.ts'
import { spokenTones } from '../../speech/pronunciation/target.ts'
import { toneTip } from '../../speech/pronunciation/tips.ts'
import { PronunciationPractice } from './PronunciationPractice.tsx'
import { QuestionTitle } from '../../practice/components/QuestionHead.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'
import { PinyinToggle, ToneChips } from './ToneChips.tsx'
import { useOwnVoice } from './useOwnVoice.ts'
import { textLanguage } from '../../../languages/script.ts'

/** A new word: big hanzi, pinyin, meaning, and (for a single character) its strokes. Reads itself once; the learner may read it back and get a tone check. */
export function IntroStep({ item, onContinue }: { item: StudyItem; onContinue: () => void }) {
  const meanings = useMeaning()
  const { autoSpeak } = useSettings().settings
  const { entry } = item
  const { rec, ownVoice } = useOwnVoice()
  const [pinyinHidden, setPinyinHidden] = useState(false)
  // The word as a one-word sentence to score; a character with several readings uses its first
  const sentence = useMemo<LessonSentence>(
    () => ({ words: [{ text: entry.hanzi, pinyin: typeof entry.pinyin === 'string' ? entry.pinyin : entry.pinyin[0] }], translation: { vi: '' } }),
    [entry],
  )
  useEffect(() => {
    if (autoSpeak && canSpeak(textLanguage(entry.hanzi))) speak(entry.hanzi)
  }, [autoSpeak, entry.hanzi])
  const spoken = useMemo(() => spokenTones(sentence), [sentence])
  // The tip follows the tone the first syllable is said with, the one the checker expects; none when it can't be read
  const firstTone = spoken?.[0] ?? getSyllableTone(sentence.words[0]?.pinyin?.trim().split(/\s+/)[0] ?? '')

  return (
    <Card className="flex min-h-[60dvh] flex-col items-center gap-4 text-center">
      <QuestionTitle>{t('lesson.newWord')}</QuestionTitle>
      <div className="my-auto flex w-full flex-col items-center gap-4">
        <WordImage hanzi={entry.hanzi} />
        <ToneHanzi entry={entry} className="text-6xl leading-tight sm:text-8xl" />
        {!pinyinHidden && (
          <>
            <PinyinText pinyin={formatPinyin(entry)} className="text-2xl text-accent-strong" />
            <ToneChips pinyin={sentence.words[0]?.pinyin ?? ''} spoken={spoken} />
          </>
        )}
        <p className="text-xl">{shortMeaning(item, meanings)}</p>
        <SpeakButtons text={entry.hanzi}>
          {sentence.words[0]?.pinyin && <PinyinToggle hidden={pinyinHidden} onToggle={() => setPinyinHidden(!pinyinHidden)} />}
        </SpeakButtons>
        {canRecord() && (
          <PronunciationPractice
            word
            sentence={sentence}
            rec={rec}
            readyTip={firstTone === undefined ? undefined : t(toneTip(firstTone))}
            ownVoice={ownVoice}
          />
        )}
        {item.kind === 'character' && <StrokeOrder hanzi={entry.hanzi} hasLocalCopy={item.entry.hskLevel !== undefined} centered />}
      </div>
      <ActionBar>
        <Button className="min-h-11 w-full" onClick={onContinue}>
          {t('practice.continue')}
        </Button>
      </ActionBar>
    </Card>
  )
}
