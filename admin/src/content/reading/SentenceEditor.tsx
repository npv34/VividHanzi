import { useId, useState } from 'react'
import { Button } from '../../../../src/components/ui/Button.tsx'
import {
  wordPinyinProblem,
  type ReadingContentSentence,
  type ReadingContentWord,
} from '../../../../src/features/content/reading.ts'
import { getMeanings } from '../../../../src/features/dictionary/dictionary.ts'
import { useDictionaryStore } from '../../../../src/features/dictionary/dictionaryContext.ts'
import { findWordEntry } from '../../../../src/features/readings/wordEntry.ts'
import { text } from '../../text.ts'
import { pinyinChoices } from './readingDraft.ts'
import type { Annotate } from './readingDraft.ts'
import { meaningWith, mergeWithNext, setWord, splitWord } from './readingEdits.ts'

const inputClasses = 'w-full rounded-xl border border-line bg-surface px-3 py-2'

type Props = {
  label: string
  sentence: ReadingContentSentence
  onChange: (sentence: ReadingContentSentence) => void
  onAddToVocabulary?: (word: ReadingContentWord) => void
  isInVocabulary?: (word: ReadingContentWord) => boolean
  /** The pinyin engine, once loaded: needed for the choices of an uncertain reading. */
  annotate?: Annotate | null
  /** Extra controls of the sentence (for instance "remove"). */
  actions?: React.ReactNode
  /** The translation fields are left out where the sentence has none to show (the speaker keeps them). */
  hideTranslation?: boolean
  /** Korean: the lesson's vocabulary words, picked as a word's base in place of its pinyin. */
  bases?: readonly string[]
}

/** One sentence as buttons for its words; choosing a word opens its fields. */
export function SentenceEditor({
  label,
  sentence,
  onChange,
  onAddToVocabulary,
  isInVocabulary,
  annotate,
  actions,
  hideTranslation,
  bases,
}: Props) {
  const id = useId()
  const { wordIndex } = useDictionaryStore()
  const [selected, setSelected] = useState<number | null>(null)
  const word = selected === null ? undefined : sentence.words[selected]

  const patchWord = (index: number, patch: Partial<ReadingContentWord>) => onChange(setWord(sentence, index, patch))
  const setMeaning = (index: number, current: ReadingContentWord, language: 'vi' | 'en', value: string) =>
    patchWord(index, { meaning: meaningWith(current, language, value) })
  const setTranslation = (language: 'vi' | 'en', value: string) => {
    const translation = { ...sentence.translation, [language]: value }
    if (language === 'en' && value === '') delete translation.en
    onChange({ ...sentence, translation })
  }

  const hint = (current: ReadingContentWord) => {
    const item = findWordEntry(wordIndex, { text: current.text, ...(current.pinyin !== undefined && { pinyin: current.pinyin }) })
    return item ? (getMeanings(item.entry.meanings, 'en')[0] ?? '') : ''
  }

  return (
    <fieldset className="flex flex-col gap-2 rounded-xl border border-line p-3">
      <legend className="px-1 font-medium">{label}</legend>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label={text.reading.sentence.words}>
        {sentence.words.map((current, index) => {
          // A Korean space is kept as a word but is nothing to edit
          if (current.text.trim() === '') return null
          const problem = !bases && wordPinyinProblem(current) !== null
          return (
            <Button
              key={index}
              variant="secondary"
              aria-invalid={problem}
              aria-pressed={selected === index}
              onClick={() => setSelected(selected === index ? null : index)}
              className={problem ? 'border-danger text-danger' : undefined}
            >
              {current.text}
            </Button>
          )
        })}
      </div>
      {word && selected !== null && (
        <div className="flex flex-col gap-2 rounded-xl bg-paper p-3">
          <div className="grid gap-2 sm:grid-cols-3">
            {bases ? (
              <div className="flex flex-col gap-1">
                <label htmlFor={`${id}-base`} className="text-sm font-medium">
                  {text.reading.sentence.base}
                </label>
                <select id={`${id}-base`} value={word.base ?? ''} onChange={(event) => patchWord(selected, { base: event.target.value })} className={inputClasses}>
                  <option value="">{text.reading.sentence.noBase}</option>
                  {/* A base no longer in the vocabulary still shows as chosen, so the teacher sees it */}
                  {[...new Set([...bases, ...(word.base ? [word.base] : [])])].map((base) => (
                    <option key={base} value={base}>
                      {base}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                <label htmlFor={`${id}-pinyin`} className="text-sm font-medium">
                  {text.reading.sentence.pinyin}
                </label>
                <input
                  id={`${id}-pinyin`}
                  value={word.pinyin ?? ''}
                  onChange={(event) => patchWord(selected, { pinyin: event.target.value })}
                  className={inputClasses}
                />
              </div>
            )}
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-vi`} className="text-sm font-medium">
                {text.reading.sentence.meaningVi}
              </label>
              <input
                id={`${id}-vi`}
                value={word.meaning?.vi ?? ''}
                onChange={(event) => setMeaning(selected, word, 'vi', event.target.value)}
                className={inputClasses}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-en`} className="text-sm font-medium">
                {text.reading.sentence.meaningEn}
              </label>
              <input
                id={`${id}-en`}
                value={word.meaning?.en ?? ''}
                placeholder={hint(word)}
                onChange={(event) => setMeaning(selected, word, 'en', event.target.value)}
                className={inputClasses}
              />
            </div>
          </div>
          {!bases && annotate && wordPinyinProblem(word) !== null && (
            <div className="flex flex-wrap gap-2">
              {pinyinChoices(word.text, annotate).map((choice) => (
                <Button key={choice} variant="secondary" onClick={() => patchWord(selected, { pinyin: choice })}>
                  {text.reading.sentence.choose(choice)}
                </Button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={selected >= sentence.words.length - 1} onClick={() => onChange(mergeWithNext(sentence, selected))}>
              {text.reading.sentence.mergeNext}
            </Button>
            <Button
              variant="secondary"
              disabled={Array.from(word.text).length < 2}
              onClick={() => {
                onChange(splitWord(sentence, selected))
                setSelected(null)
              }}
            >
              {text.reading.sentence.split}
            </Button>
            {onAddToVocabulary &&
              (isInVocabulary?.(word) ? (
                <Button variant="secondary" disabled>
                  {text.reading.sentence.inVocabulary}
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => onAddToVocabulary(word)}>{text.reading.sentence.addToVocabulary}</Button>
              ))}
          </div>
        </div>
      )}
      {!hideTranslation && (
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-tvi`} className="text-sm font-medium">
              {text.reading.sentence.translationVi}
            </label>
            <input
              id={`${id}-tvi`}
              value={sentence.translation.vi}
              onChange={(event) => setTranslation('vi', event.target.value)}
              className={inputClasses}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-ten`} className="text-sm font-medium">
              {text.reading.sentence.translationEn}
            </label>
            <input
              id={`${id}-ten`}
              value={sentence.translation.en ?? ''}
              onChange={(event) => setTranslation('en', event.target.value)}
              className={inputClasses}
            />
          </div>
        </div>
      )}
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </fieldset>
  )
}
