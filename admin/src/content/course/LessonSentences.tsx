import { useState } from 'react'
import { Button } from '../../../../src/components/ui/Button.tsx'
import type { LessonSentence } from '../../../../src/features/content/course.ts'
import type { ReadingContentSentence } from '../../../../src/features/content/reading.ts'
import { useDictionaryStore } from '../../../../src/features/dictionary/dictionaryContext.ts'
import { text } from '../../text.ts'
import { draftSentence, type Annotate } from '../reading/readingDraft.ts'
import { SentenceEditor } from '../reading/SentenceEditor.tsx'

const inputClasses = 'rounded-xl border border-line bg-surface px-3 py-2'
// Same rule as the learner's fill-in-the-blank: a word of Han characters only
const HAN_WORD = /^\p{Script=Han}+$/u
const LETTER = /\p{L}/u
let keyCount = 0

type Props = {
  sentences: LessonSentence[]
  onChange: (sentences: LessonSentence[]) => void
  annotate: Annotate | null
  /** Korean: drafts each line without the pinyin engine. */
  draftLine?: (line: string) => ReadingContentSentence
  /** Korean: the lesson's vocabulary words, offered as each word's base. */
  bases?: readonly string[]
}

/** Example sentences: one per line of the box, then each is edited like a reading sentence, with its blank. */
export function LessonSentences({ sentences, onChange, annotate, draftLine, bases }: Props) {
  // A Korean blank can be any word with letters; a Chinese one needs hanzi
  const blankable = (word: string) => (bases ? LETTER : HAN_WORD).test(word)
  const { wordIndex } = useDictionaryStore()
  const [lines, setLines] = useState('')
  // Stable keys, parallel to `sentences`: a deleted sentence must not hand its open panel to the next one
  const [keys, setKeys] = useState<string[]>([])
  // Kept in step with `sentences` while rendering (React's "adjust state on a prop change")
  if (keys.length !== sentences.length) {
    const next = keys.slice(0, sentences.length)
    while (next.length < sentences.length) next.push(`sentence-${++keyCount}`)
    setKeys(next)
  }

  const add = () => {
    const draft = draftLine ?? (annotate && ((line: string) => draftSentence(line, wordIndex, annotate)))
    if (!draft) return
    const drafted = lines
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '')
      .map(draft)
    onChange([...sentences, ...drafted])
    setLines('')
  }

  const change = (index: number, next: LessonSentence) => onChange(sentences.map((s, i) => (i === index ? next : s)))

  return (
    <section aria-label={text.course.lesson.sentences} className="flex flex-col gap-3">
      <h3 className="text-lg font-semibold">{text.course.lesson.sentences}</h3>
      <label className="flex flex-col gap-1 font-medium">
        {bases ? text.course.lesson.sentenceLinesKo : text.course.lesson.sentenceLines}
        <textarea value={lines} onChange={(event) => setLines(event.target.value)} rows={3} className={inputClasses} />
      </label>
      <div>
        <Button variant="secondary" disabled={(!annotate && !draftLine) || lines.trim() === ''} onClick={add}>
          {text.course.lesson.addSentences}
        </Button>
      </div>
      {sentences.map((sentence, i) => (
        <SentenceEditor
          key={keys[i] ?? i}
          label={text.course.lesson.sentence(i + 1)}
          sentence={sentence}
          annotate={annotate}
          bases={bases}
          // Merging or splitting words shifts the indexes: the blank would point at the wrong word
          onChange={(next) => {
            const { blank, ...rest } = sentence
            change(i, {
              ...rest,
              words: next.words,
              translation: next.translation,
              ...(blank !== undefined &&
                next.words.length === rest.words.length &&
                blankable(next.words[blank]?.text ?? '') && { blank }),
            })
          }}
          actions={
            <>
              <select
                aria-label={text.course.lesson.blank(i + 1)}
                value={sentence.blank ?? ''}
                onChange={(event) => {
                  const { blank: _blank, ...rest } = sentence
                  change(i, event.target.value === '' ? rest : { ...rest, blank: Number(event.target.value) })
                }}
                className={inputClasses}
              >
                <option value="">{text.course.lesson.noBlank}</option>
                {sentence.words.map((word, w) =>
                  blankable(word.text) ? (
                    <option key={w} value={w}>
                      {word.text}
                    </option>
                  ) : null,
                )}
              </select>
              <span className="text-sm text-ink-muted">{text.course.lesson.blankHint}</span>
              <Button
                variant="danger-quiet"
                onClick={() => {
                  setKeys((current) => current.filter((_, k) => k !== i))
                  onChange(sentences.filter((_, s) => s !== i))
                }}
              >
                {text.course.lesson.removeSentence(i + 1)}
              </Button>
            </>
          }
        />
      ))}
    </section>
  )
}
