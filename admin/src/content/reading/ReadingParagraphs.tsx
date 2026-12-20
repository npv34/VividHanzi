import { useState } from 'react'
import { Button } from '../../../../src/components/ui/Button.tsx'
import type {
  ReadingContentParagraph,
  ReadingContentSentence,
  ReadingContentWord,
} from '../../../../src/features/content/reading.ts'
import { useDictionaryStore } from '../../../../src/features/dictionary/dictionaryContext.ts'
import { text } from '../../text.ts'
import { draftSentence, type Annotate } from './readingDraft.ts'
import { SentenceEditor } from './SentenceEditor.tsx'

type Props = {
  paragraphs: ReadingContentParagraph[]
  onChange: (paragraphs: ReadingContentParagraph[]) => void
  annotate: Annotate | null
  onAddToVocabulary?: (word: ReadingContentWord) => void
  isInVocabulary?: (word: ReadingContentWord) => boolean
  /** Korean: drafts a typed sentence without the pinyin engine. */
  draftLine?: (line: string) => ReadingContentSentence
  /** Korean: the lesson's vocabulary words, offered as each word's base. */
  bases?: readonly string[]
}

const inputClasses = 'w-full rounded-xl border border-line bg-surface px-3 py-2'

function AddSentence({
  number,
  annotate,
  draftLine,
  onAdd,
}: {
  number: number
  annotate: Annotate | null
  draftLine?: (line: string) => ReadingContentSentence
  onAdd: (sentence: ReadingContentSentence) => void
}) {
  const { wordIndex } = useDictionaryStore()
  const [chinese, setChinese] = useState('')
  const add = () => {
    if (chinese.trim() === '') return
    if (draftLine) onAdd(draftLine(chinese.trim()))
    else if (annotate) onAdd(draftSentence(chinese.trim(), wordIndex, annotate))
    else return
    setChinese('')
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        aria-label={text.reading.paragraphs.newSentence(number)}
        value={chinese}
        onChange={(event) => setChinese(event.target.value)}
        className={`${inputClasses} max-w-sm`}
      />
      <Button variant="secondary" disabled={(!annotate && !draftLine) || chinese.trim() === ''} onClick={add}>
        {text.reading.paragraphs.addSentence}
      </Button>
    </div>
  )
}

/** The paragraphs of the reading: the speaker and each sentence, with their words and translations. */
export function ReadingParagraphs({ paragraphs, onChange, annotate, onAddToVocabulary, isInVocabulary, draftLine, bases }: Props) {
  const change = (index: number, paragraph: ReadingContentParagraph) =>
    onChange(paragraphs.map((current, i) => (i === index ? paragraph : current)))
  const shared = { annotate, onAddToVocabulary, isInVocabulary, bases }

  // The last sentence of a paragraph takes the paragraph with it (and its speaker)
  const removeSentence = (index: number, s: number) => {
    const paragraph = paragraphs[index]
    if (!paragraph) return
    if (paragraph.sentences.length <= 1) onChange(paragraphs.filter((_, i) => i !== index))
    else change(index, { ...paragraph, sentences: paragraph.sentences.filter((_, i) => i !== s) })
  }

  // The speaker's words and "：" go in front of the first sentence
  const dropSpeaker = (index: number, paragraph: ReadingContentParagraph) => {
    const { speaker, ...rest } = paragraph
    if (!speaker) return
    const prefix: ReadingContentWord[] = [...speaker.words, { text: '：' }]
    const [first, ...others] = paragraph.sentences
    const sentences = first
      ? [{ ...first, words: [...prefix, ...first.words] }, ...others]
      : [{ words: prefix, translation: { vi: '' } }]
    change(index, { ...rest, sentences })
  }

  return (
    <div className="flex flex-col gap-4">
      {paragraphs.map((paragraph, p) => (
        <div key={p} className="flex flex-col gap-2">
          {paragraph.speaker && (
            <SentenceEditor
              {...shared}
              label={text.reading.sentence.speaker(p + 1)}
              sentence={paragraph.speaker}
              onChange={(speaker) => change(p, { ...paragraph, speaker })}
              actions={<Button variant="danger-quiet" onClick={() => dropSpeaker(p, paragraph)}>{text.reading.paragraphs.removeSpeaker}</Button>}
            />
          )}
          {paragraph.sentences.map((sentence, s) => (
            <SentenceEditor
              key={s}
              {...shared}
              label={text.reading.sentence.sentence(p + 1, s + 1)}
              sentence={sentence}
              onChange={(next) => change(p, { ...paragraph, sentences: paragraph.sentences.map((x, i) => (i === s ? next : x)) })}
              actions={
                <Button variant="danger-quiet" onClick={() => removeSentence(p, s)}>
                  {text.reading.paragraphs.removeSentence}
                </Button>
              }
            />
          ))}
          <AddSentence
            number={p + 1}
            annotate={annotate}
            draftLine={draftLine}
            onAdd={(sentence) => change(p, { ...paragraph, sentences: [...paragraph.sentences, sentence] })}
          />
        </div>
      ))}
    </div>
  )
}
