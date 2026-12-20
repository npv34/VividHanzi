import { useState, type ReactNode } from 'react'
import { Button } from '../../../../src/components/ui/Button.tsx'
import { LECTURE_LIMITS, type AskBlock, type LectureBlock, type LectureExample, type SayBlock } from '../../../../src/features/content/lecture.ts'
import { pickLocalized } from '../../../../src/features/content/localized.ts'
import { wordPinyinProblem } from '../../../../src/features/content/reading.ts'
import type { LocalizedText } from '../../../../src/features/content/types.ts'
import { useDictionaryStore } from '../../../../src/features/dictionary/dictionaryContext.ts'
import { text } from '../../text.ts'
import { draftSentence, type Annotate } from '../reading/readingDraft.ts'
import { swap } from './courseEdits.ts'

const t = text.course.lesson.lectureEditor
const inputClasses = 'min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2'
const MAX_OPTIONS = 4
let keyCount = 0

const withText = (current: LocalizedText | undefined, language: 'vi' | 'en', value: string): LocalizedText => {
  const next = { vi: '', ...current, [language]: value }
  if (next.en === '') delete next.en
  return next
}
/** An optional text with nothing in it is left out. */
const orUnset = (value: LocalizedText) => (value.vi === '' && value.en === undefined ? undefined : value)
/** The parser's key order, whichever field is filled in first: the course diff compares lessons as JSON. */
const EMPTY_EXAMPLE: { [K in keyof Required<LectureExample>]: LectureExample[K] } = { zh: '', pinyin: '', meaning: undefined, note: undefined }
/** `item` with the changes; fields set to undefined are removed, so the course diff stays quiet. */
const patched = <T extends object>(item: T, changes: Partial<T>): T =>
  Object.fromEntries(Object.entries({ ...item, ...changes }).filter(([, value]) => value !== undefined)) as T

type Props = {
  blocks: LectureBlock[]
  onChange: (blocks: LectureBlock[]) => void
  annotate: Annotate | null
  /** The "AI drafts it" button, next to the ones that add a block. */
  aiDraft?: ReactNode
  /** Korean examples: no pinyin, no stroke order. */
  korean?: boolean
}

/** The lecture of the lesson: talks with their examples, and quizzes, in the order the learner meets them. */
export function LessonLecture({ blocks, onChange, annotate, aiDraft, korean }: Props) {
  // Stable keys, parallel to `blocks`: the focus follows a moved block
  const [keys, setKeys] = useState<string[]>([])
  // Kept in step with `blocks` while rendering (React's "adjust state on a prop change")
  if (keys.length !== blocks.length) {
    const next = keys.slice(0, blocks.length)
    while (next.length < blocks.length) next.push(`block-${++keyCount}`)
    setKeys(next)
  }
  const full = blocks.length >= LECTURE_LIMITS.blocks
  const change = (index: number, next: LectureBlock) => onChange(blocks.map((block, i) => (i === index ? next : block)))
  const move = (index: number, offset: -1 | 1) => {
    setKeys(swap(keys, index, offset))
    onChange(swap(blocks, index, offset))
  }

  return (
    <section aria-label={text.course.lesson.lecture} className="flex flex-col gap-3">
      <h3 className="text-lg font-semibold">{text.course.lesson.lecture}</h3>
      <p className="text-sm text-ink-muted">{t.hint}</p>
      {blocks.map((block, i) => (
        <fieldset key={keys[i] ?? i} className="flex flex-col gap-3 rounded-xl border border-line p-3">
          <legend className="px-1 font-medium">{t.block(i + 1, block.type)}</legend>
          {block.type === 'say' ? (
            <SayFields n={i + 1} block={block} annotate={annotate} korean={korean} onChange={(next) => change(i, next)} />
          ) : (
            <AskFields n={i + 1} block={block} korean={korean} onChange={(next) => change(i, next)} />
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" aria-label={t.moveUp(i + 1)} disabled={i === 0} onClick={() => move(i, -1)}>
              {text.course.moveUp}
            </Button>
            <Button variant="secondary" aria-label={t.moveDown(i + 1)} disabled={i === blocks.length - 1} onClick={() => move(i, 1)}>
              {text.course.moveDown}
            </Button>
            <Button
              variant="danger-quiet"
              onClick={() => {
                setKeys(keys.filter((_, k) => k !== i))
                onChange(blocks.filter((_, b) => b !== i))
              }}
            >
              {t.remove(i + 1)}
            </Button>
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={full} onClick={() => onChange([...blocks, { type: 'say', text: { vi: '' }, examples: [] }])}>
          {t.addSay}
        </Button>
        <Button
          variant="secondary"
          disabled={full}
          onClick={() => onChange([...blocks, { type: 'ask', question: { prompt: { vi: '' }, options: [{ vi: '' }, { vi: '' }], answer: 0 } }])}
        >
          {t.addAsk}
        </Button>
        {aiDraft}
      </div>
    </section>
  )
}

type LocalizedProps = {
  /** Which block or example it belongs to: needed only by screen readers, the place shows it. */
  at: string
  name: string
  value: LocalizedText | undefined
  onChange: (value: LocalizedText) => void
  multiline?: boolean
}

/** One text in Vietnamese and in English. */
function LocalizedFields({ at, name, value, onChange, multiline = false }: LocalizedProps) {
  const Field = multiline ? 'textarea' : 'input'
  return (
    <div className="flex min-w-0 flex-1 flex-wrap gap-2">
      {(['vi', 'en'] as const).map((language) => {
        const label = `${name} (${t.languages[language]})`
        return (
          <Field
            key={language}
            aria-label={`${at}: ${label}`}
            placeholder={label}
            value={value?.[language] ?? ''}
            onChange={(event) => onChange(withText(value, language, event.target.value))}
            className={inputClasses}
            {...(multiline && { rows: 4 })}
          />
        )
      })}
    </div>
  )
}

function SayFields({ n, block, annotate, korean, onChange }: { n: number; block: SayBlock; annotate: Annotate | null; korean?: boolean; onChange: (block: SayBlock) => void }) {
  const { wordIndex } = useDictionaryStore()
  const { examples } = block
  const change = (index: number, changes: Partial<LectureExample>) =>
    onChange({ ...block, examples: examples.map((example, i) => (i === index ? patched({ ...EMPTY_EXAMPLE, ...example }, changes) : example)) })
  /** The engine's pinyin, or nothing when a character is missing or uncertain. */
  const read = (zh: string) => {
    const words = annotate ? draftSentence(zh, wordIndex, annotate).words : []
    return words.some(wordPinyinProblem) ? '' : words.flatMap((word) => word.pinyin ?? []).join(' ')
  }

  return (
    <>
      <LocalizedFields at={t.at(n)} name={t.sayText} value={block.text} onChange={(value) => onChange({ ...block, text: value })} multiline />
      {examples.map((example, e) => (
        <div key={e} className="flex flex-col gap-2 rounded-xl border border-line p-3">
          <div className="flex flex-wrap gap-2">
            <input
              aria-label={`${t.exampleAt(n, e + 1)}: ${korean ? t.ko : t.zh}`}
              placeholder={korean ? t.ko : t.zh}
              lang={korean ? 'ko' : 'zh'}
              value={example.zh}
              onChange={(event) => {
                const zh = event.target.value
                // Pinyin that is not the engine's own was written by the teacher: kept
                const own = example.pinyin !== '' && example.pinyin !== read(example.zh)
                change(e, { zh, ...(annotate && !korean && !own && { pinyin: read(zh) }) })
              }}
              className={inputClasses}
            />
            {!korean && (
              <input
                aria-label={`${t.exampleAt(n, e + 1)}: ${t.pinyin}`}
                placeholder={t.pinyin}
                value={example.pinyin}
                onChange={(event) => change(e, { pinyin: event.target.value })}
                className={inputClasses}
              />
            )}
          </div>
          <LocalizedFields
            at={t.exampleAt(n, e + 1)}
            name={t.meaning}
            value={example.meaning}
            onChange={(value) => change(e, { meaning: orUnset(value) })}
          />
          <LocalizedFields
            at={t.exampleAt(n, e + 1)}
            name={t.note}
            value={example.note}
            onChange={(value) => change(e, { note: pickLocalized(value, 'vi') ? value : undefined })}
            multiline
          />
          <div>
            <Button variant="danger-quiet" aria-label={t.removeExample(n, e + 1)} onClick={() => onChange({ ...block, examples: examples.filter((_, i) => i !== e) })}>
              {text.course.delete}
            </Button>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          variant="secondary"
          disabled={examples.length >= LECTURE_LIMITS.examples}
          onClick={() => onChange({ ...block, examples: [...examples, { zh: '', pinyin: '' }] })}
        >
          {t.addExample}
        </Button>
        {(korean ? (['repeat'] as const) : (['repeat', 'strokes'] as const)).map((flag) => (
          <label key={flag} className="flex items-center gap-2">
            <input
              type="checkbox"
              aria-label={`${t.at(n)}: ${t[flag]}`}
              checked={block[flag] === true}
              onChange={(event) => onChange(patched(block, { [flag]: event.target.checked || undefined }))}
            />
            {t[flag]}
          </label>
        ))}
      </div>
    </>
  )
}

function AskFields({ n, block, korean, onChange }: { n: number; block: AskBlock; korean?: boolean; onChange: (block: AskBlock) => void }) {
  const { question } = block
  const { options, answer } = question
  const change = (changes: Partial<AskBlock['question']>) => onChange({ ...block, question: { ...question, ...changes } })

  return (
    <>
      <LocalizedFields at={t.at(n)} name={t.prompt} value={question.prompt} onChange={(prompt) => change({ prompt })} />
      <input
        aria-label={korean ? t.listenKo(n) : t.listen(n)}
        placeholder={korean ? t.listenPlaceholderKo : t.listenPlaceholder}
        lang={korean ? 'ko' : 'zh'}
        value={block.listen ?? ''}
        onChange={(event) => onChange(patched(block, { listen: event.target.value || undefined }))}
        className={inputClasses}
      />
      {options.map((option, o) => (
        <div key={o} className="flex flex-wrap items-center gap-2">
          <input
            type="radio"
            aria-label={t.answer(n, o + 1)}
            title={text.course.lesson.answerTitle}
            checked={answer === o}
            onChange={() => change({ answer: o })}
          />
          <LocalizedFields
            at={t.at(n)}
            name={t.option(o + 1)}
            value={option}
            onChange={(next) => change({ options: options.map((current, i) => (i === o ? next : current)) })}
          />
          <Button
            variant="danger-quiet"
            aria-label={t.removeOption(n, o + 1)}
            disabled={options.length <= 2}
            onClick={() => change({ options: options.filter((_, i) => i !== o), answer: o < answer ? answer - 1 : o === answer ? 0 : answer })}
          >
            {text.course.delete}
          </Button>
        </div>
      ))}
      <div>
        <Button variant="secondary" disabled={options.length >= MAX_OPTIONS} onClick={() => change({ options: [...options, { vi: '' }] })}>
          {text.course.lesson.addOption}
        </Button>
      </div>
      <LocalizedFields
        at={t.at(n)}
        name={t.explain}
        value={block.explain}
        onChange={(value) => onChange(patched(block, { explain: orUnset(value) }))}
        multiline
      />
    </>
  )
}
