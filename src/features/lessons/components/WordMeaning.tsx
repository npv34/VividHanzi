import { t } from '../../../i18n/index.ts'
import { toWord } from '../../content/reading.ts'
import type { LessonSentence } from '../../content/course.ts'
import { useLoadText } from '../../dictionary/dictionaryContext.ts'
import { WordDetails } from '../../readings/components/ReadingView.tsx'
import { useMeaningLanguage } from '../../settings/settingsContext.ts'

/** What a tapped word of a sentence means, under the sentence. Without the dictionary link and "learn this word" of the readings: nothing here leads out of the lesson. */
export function WordMeaning({ sentence, index, onClose }: { sentence: LessonSentence; index: number; onClose: () => void }) {
  const language = useMeaningLanguage()
  const word = sentence.words[index]!
  useLoadText(word.text)
  return (
    <div role="status" className="rounded-xl bg-paper p-3 text-left">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm text-ink-muted">{t('readings.wordMeaning')}</h3>
        <button type="button" className="-my-2 -mr-2 flex size-11 items-center justify-center rounded-xl text-xl text-ink-muted hover:bg-accent-soft" aria-label={t('readings.closeWordMeaning')} title={t('readings.closeWordMeaning')} onClick={onClose}>
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      <WordDetails word={toWord(word, language)} sentence={undefined} level={undefined} hsk5Words={[]} preview />
    </div>
  )
}
