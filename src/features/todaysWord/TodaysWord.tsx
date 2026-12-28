import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router'
import { Card } from '../../components/ui/Card.tsx'
import { Loading } from '../../components/ui/Loading.tsx'
import { usePublishedContent } from '../content/contentContext.ts'
import { t } from '../../i18n/index.ts'
import { toDateKey } from '../../lib/dates.ts'
import { PinyinText } from '../dictionary/components/PinyinText.tsx'
import { ToneHanzi } from '../dictionary/components/ToneHanzi.tsx'
import { getMeanings } from '../dictionary/dictionary.ts'
import { useDictionary, useDictionaryStore } from '../dictionary/dictionaryContext.ts'
import { hsk } from '../dictionary/hskData.ts'
import { useMeaningLanguage } from '../settings/settingsContext.ts'
import { SpeakButton } from '../speech/SpeakButton.tsx'
import { useStudyProgress } from '../../languages/useStudyProgress.ts'
import { useCanSpeak } from '../speech/useCanSpeak.ts'
import { BEGINNER_WORDS, createDailyWordPool, getTodaysWord, type DailyWord } from './todaysWord.ts'

/**
 * Home card with today's word. The HSK 5 list is loaded on its own
 * so it doesn't weigh on the app's first load.
 */
export function TodaysWord({ now }: { now: Date }) {
  const [daily, setDaily] = useState<DailyWord>()
  const today = toDateKey(now)
  const language = useMeaningLanguage()
  const titleId = useId()
  const canSpeak = useCanSpeak()
  const beginner = Object.keys(useStudyProgress().items).length < BEGINNER_WORDS

  // After the courses and the HSK data, which Home does not wait for (see AppLayout)
  const { hasBase } = useDictionaryStore()
  useDictionary()
  const contentReady = usePublishedContent().status === 'ready' && hasBase()

  useEffect(() => {
    // After the courses: on a slow network this list would hold them back
    if (!contentReady) return
    let active = true
    void import('../../data/hsk5/words.ts').then(({ hsk5Words }) => {
      if (active) setDaily(getTodaysWord(createDailyWordPool(hsk().allWords, hsk5Words, beginner), today))
    })
    return () => {
      active = false
    }
  }, [today, contentReady, beginner])

  return (
    <Card aria-labelledby={titleId} className="py-3 sm:py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={titleId} className="text-sm font-medium text-ink-muted">
          {t('todaysWord.title')}
        </h2>
        {daily && <span className="text-sm text-ink-muted">HSK {daily.level}</span>}
      </div>
      {daily ? (
        // One line: the entry page has every meaning
        <div className="mt-1 flex items-center gap-2">
          <Link to={daily.path} className="-ml-2 flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 hover:bg-paper">
            <ToneHanzi entry={daily.word} className="shrink-0 text-2xl" />
            <PinyinText pinyin={daily.word.pinyin} className="shrink-0" />
            <span className="min-w-0 truncate text-ink-muted">{getMeanings(daily.word.meanings, language)[0]}</span>
          </Link>
          {canSpeak && (
            <SpeakButton text={daily.word.hanzi} label={t('lesson.listen')} className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-xl hover:bg-accent-soft" />
          )}
        </div>
      ) : (
        <div className="mt-1 flex min-h-11 items-center">
          <Loading label={t('todaysWord.loading')} shape="line" />
        </div>
      )}
    </Card>
  )
}
