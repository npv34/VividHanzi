import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Button } from '../../../../src/components/ui/Button.tsx'
import { isValidSlug } from '../../../../src/features/content/localized.ts'
import { emptyReading, type ReadingContentSentence, type ReadingContentWord } from '../../../../src/features/content/reading.ts'
import type { LessonContent, LessonWord } from '../../../../src/features/content/course.ts'
import type { LanguageCode } from '../../../../src/languages/index.ts'
import { draftKoreanReading, draftKoreanSentence, followRename } from './koreanDraft.ts'
import { LessonVocab } from './LessonVocab.tsx'
import type { TopicSetContent } from '../../../../src/features/content/topicSet.ts'
import { useDictionary } from '../../../../src/features/dictionary/dictionaryContext.ts'
import { getStudyItem } from '../../../../src/features/dictionary/studyItem.ts'
import { grammarPoints } from '../../../../src/data/grammar.ts'
import { text } from '../../text.ts'
import { contentTitle, listContent } from '../contentApi.ts'
import { useAnnotate } from '../reading/pinyinEngine.ts'
import { ReadingParagraphs } from '../reading/ReadingParagraphs.tsx'
import { SpeakerVoices } from './SpeakerVoices.tsx'
import { ReadingTextInput } from '../reading/ReadingTextInput.tsx'
import { TopicSetItems } from '../topicSet/TopicSetItems.tsx'
import { Tabs } from '../../components/Tabs.tsx'
import { LectureDraftDialog } from './LectureDraftDialog.tsx'
import { LessonLecture } from './LessonLecture.tsx'
import { LessonQuestions } from './LessonQuestions.tsx'
import { LessonSentences } from './LessonSentences.tsx'
import { ordered } from './ordered.ts'

const inputClasses = 'w-full rounded-xl border border-line bg-surface px-3 py-2'


type Props = {
  lesson: LessonContent
  /** Gets a function of the lesson as it is when applied: the editor's handlers can run after an await. */
  onChange: (update: (lesson: LessonContent) => LessonContent) => void
  client: SupabaseClient
  /** Learners may already have finished it. */
  published?: boolean
  /** Text a review item points at (a word or a sentence): shown and focused when `n` changes. */
  focus?: { text: string; n: number }
  /** Given only while the course can be edited and no import runs: shows the "rebuild from PDF" button. */
  onRebuild?: () => void
  /** The lesson as it is when called. Given only while the course can be edited: the AI draft of the lecture needs it. */
  lessonNow?: () => LessonContent | undefined
  /** The course's language: Korean lessons keep their own vocabulary and have no pinyin. */
  language?: LanguageCode
}

const textOf = (el: Element) => Array.from(el.querySelectorAll('[role="group"] button'), (b) => b.textContent ?? '').join('')

/** The word button to focus for `target`: in the first sentence holding it, the word itself or one with a pinyin problem. */
function findTarget(root: HTMLElement, target: string): HTMLElement | null {
  const fieldset = Array.from(root.querySelectorAll('fieldset')).find((f) => textOf(f).includes(target))
  if (!fieldset) return null
  const words = Array.from(fieldset.querySelectorAll<HTMLElement>('[role="group"] button'))
  return words.find((b) => b.textContent === target) ?? words.find((b) => b.getAttribute('aria-invalid') === 'true') ?? words[0] ?? null
}

/** Everything of one lesson: title, lecture, words, grammar, example sentences, dialogue and questions. */
export function LessonEditor({ lesson, onChange, client, published, focus, onRebuild, lessonNow, language = 'zh' }: Props) {
  const korean = language !== 'zh'
  const id = useId()
  const root = useRef<HTMLElement>(null)
  const pending = useRef<string | null>(null)
  const { annotate, failed: engineFailed } = useAnnotate()
  const dictionary = useDictionary()
  const [newSlug, setNewSlug] = useState('')
  const [slugError, setSlugError] = useState<string | null>(null)
  const [extraNotes, setExtraNotes] = useState<[string, string][]>([])
  const [adding, setAdding] = useState(false)
  const [titleZh, setTitleZh] = useState('')
  const [body, setBody] = useState('')
  const [tab, setTab] = useState('words')
  // slug → title of every grammar note there is: the built-in ones, then the ones teachers wrote
  const notes = useMemo(() => new Map([...grammarPoints.map((g): [string, string] => [g.id, g.title]), ...extraNotes]), [extraNotes])

  useEffect(() => {
    let cancelled = false
    // A failed list leaves the bundled notes as the only suggestions
    listContent(client, { kind: 'grammar' }).then(
      (rows) => !cancelled && setExtraNotes(rows.map((row): [string, string] => [row.slug, contentTitle(row.kind, row.draft)])),
      () => {},
    )
    return () => {
      cancelled = true
    }
  }, [client])

  // A review item was picked: open the tab holding its text, then (once shown) focus it
  useEffect(() => {
    if (!focus || !root.current) return
    // "Thiếu bản dịch: 你好" points at 你好
    const target = focus.text.slice(focus.text.lastIndexOf(': ') + 1).trim()
    const found = findTarget(root.current, target)
    const panel = found?.closest('[role="tabpanel"]')?.id.split('-panel-')[1]
    setTab(panel ?? 'words')
    pending.current = found ? target : null
  }, [focus?.n]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (pending.current === null || !root.current) return
    const found = findTarget(root.current, pending.current)
    pending.current = null
    found?.scrollIntoView?.({ block: 'center' })
    found?.focus()
  })

  const patch = (changes: Partial<LessonContent> | ((current: LessonContent) => Partial<LessonContent>)) =>
    onChange((current) => ordered({ ...current, ...(typeof changes === 'function' ? changes(current) : changes) }))
  const setTitle = (language: 'vi' | 'en', value: string) =>
    patch((current) => {
      const title = { ...current.title, [language]: value }
      if (title.en === '') delete title.en
      return { title }
    })

  const wordSet: TopicSetContent = {
    name: lesson.title,
    description: { vi: '' },
    icon: '',
    itemIds: lesson.words,
    meanings: lesson.meanings ?? {},
  }
  const invalid = lesson.grammar.filter((slug) => !isValidSlug(slug))
  const unknown = lesson.grammar.filter((slug) => isValidSlug(slug) && !notes.has(slug))
  const addSlug = () => {
    const slug = newSlug.trim()
    if (slug === '') return
    if (!isValidSlug(slug)) return setSlugError(slug)
    setSlugError(null)
    setNewSlug('')
    patch((c) => (c.grammar.includes(slug) ? {} : { grammar: [...c.grammar, slug] }))
  }
  const { dialogue } = lesson
  const showInput = adding
  const vocab = lesson.vocab ?? []
  const bases = korean ? vocab.map((w) => w.text) : undefined
  const draftLine = korean ? (line: string) => draftKoreanSentence(line, vocab) : undefined
  // One word typed at a time: sentence words follow it when its text changes (see followRename)
  const setVocab = (next: LessonWord[]) =>
    patch((current) => {
      const before = current.vocab ?? []
      const i = next.length === before.length ? next.findIndex((w, k) => w.text !== before[k]!.text) : -1
      if (i < 0) return { vocab: next }
      const follow = (s: ReadingContentSentence) => followRename(s, before[i]!.text, next[i]!.text)
      const d = current.dialogue
      return {
        vocab: next,
        sentences: current.sentences.map((s) => ({ ...s, ...follow(s) })),
        ...(d && {
          dialogue: { ...d, title: follow(d.title), paragraphs: d.paragraphs.map((p) => ({ ...p, ...(p.speaker && { speaker: follow(p.speaker) }), sentences: p.sentences.map(follow) })) },
        }),
      }
    })

  const sameWord = (a: ReadingContentWord, b: ReadingContentWord) => a.text === b.text && a.pinyin === b.pinyin
  const addToVocabulary = (word: ReadingContentWord) => {
    patch((current) => {
      const d = current.dialogue
      return d && !d.vocabulary.some((v) => sameWord(v, word)) ? { dialogue: { ...d, vocabulary: [...d.vocabulary, word] } } : {}
    })
  }

  return (
    <section ref={root} aria-label={text.course.lessonEditor} className="flex flex-col gap-6 rounded-xl border border-line bg-surface p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-vi`} className="font-medium">
            {text.course.lessonTitleVi}
          </label>
          <input
            id={`${id}-vi`}
            value={lesson.title.vi}
            onChange={(event) => setTitle('vi', event.target.value)}
            className={inputClasses}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-en`} className="font-medium">
            {text.course.lessonTitleEn}
          </label>
          <input
            id={`${id}-en`}
            value={lesson.title.en ?? ''}
            onChange={(event) => setTitle('en', event.target.value)}
            className={inputClasses}
          />
        </div>
      </div>
      {onRebuild && (
        <div>
          <Button variant="secondary" onClick={onRebuild}>{text.rebuildLesson.open}</Button>
        </div>
      )}
      {engineFailed && !korean && (
        <p role="alert" className="text-danger">
          {text.reading.engineError}
        </p>
      )}

      <Tabs
        label={text.course.lessonEditor}
        scroll
        selected={tab}
        onSelect={setTab}
        tabs={[
          { id: 'lecture', label: `${text.course.lesson.lecture} (${lesson.lecture?.length ?? 0})`, panel: (
            // Without a block there is no lecture: an empty one would count as one in the validation
            <LessonLecture
              blocks={lesson.lecture ?? []}
              onChange={(blocks) => patch({ lecture: blocks.length > 0 ? blocks : undefined })}
              annotate={korean ? null : annotate}
              korean={korean}
              aiDraft={
                lessonNow && (
                  <LectureDraftDialog
                    client={client}
                    language={language}
                    lesson={lesson}
                    words={korean ? vocab.map((w) => w.text) : lesson.words.flatMap((itemId) => getStudyItem(dictionary, itemId)?.entry.hanzi ?? [])}
                    grammar={lesson.grammar.map((slug) => notes.get(slug) || slug)}
                    lessonNow={lessonNow}
                    onDraft={(lecture) => patch({ lecture })}
                  />
                )
              }
            />
          ) },
          { id: 'words', label: `${text.course.lesson.words} (${korean ? vocab.length : lesson.words.length})`, panel: korean ? (
            <LessonVocab vocab={vocab} onChange={setVocab} />
          ) : (
            <>
      <section aria-label={text.course.lesson.words} className="flex flex-col gap-3">
        <h3 className="text-lg font-semibold">{text.course.lesson.words}</h3>
        {published && lesson.lecture && lesson.words.length === 0 && <p className="text-danger">{text.course.lesson.publishedNoWords}</p>}
        <TopicSetItems content={wordSet} onChange={(next) => patch({ words: next.itemIds, meanings: next.meanings })} />
      </section>
            </>
          ) },
          { id: 'sentences', label: `${text.course.lesson.sentences} (${lesson.sentences.length})`, panel: (
            <>
      <LessonSentences sentences={lesson.sentences} onChange={(sentences) => patch({ sentences })} annotate={korean ? null : annotate} draftLine={draftLine} bases={bases} />
            </>
          ) },
          { id: 'dialogue', label: dialogue ? `${text.course.lesson.dialogue} ✓` : text.course.lesson.dialogue, panel: (
            <>
      <section aria-label={text.course.lesson.dialogue} className="flex flex-col gap-3">
        <h3 className="text-lg font-semibold">{text.course.lesson.dialogue}</h3>
        {/* The turns first: the boxes below only replace them with pasted text */}
        {dialogue && (
          <ReadingParagraphs
            paragraphs={dialogue.paragraphs}
            onChange={(paragraphs) => patch((current) => (current.dialogue ? { dialogue: { ...current.dialogue, paragraphs } } : {}))}
            annotate={korean ? null : annotate}
            draftLine={draftLine}
            bases={bases}
            // Korean words are learned from the lesson vocabulary, not the dialogue's own list
            {...(!korean && { onAddToVocabulary: addToVocabulary, isInVocabulary: (word: ReadingContentWord) => dialogue.vocabulary.some((v) => sameWord(v, word)) })}
          />
        )}
        {dialogue && (
          <SpeakerVoices
            dialogue={dialogue}
            onChange={(speakers) =>
              patch((current) => {
                if (!current.dialogue) return {}
                const { speakers: _old, ...rest } = current.dialogue
                return { dialogue: speakers ? { ...rest, speakers } : rest }
              })
            }
          />
        )}
        {showInput && (
          <ReadingTextInput
            title={titleZh}
            body={body}
            onTitle={setTitleZh}
            onBody={setBody}
            paragraphCount={dialogue?.paragraphs.length ?? 0}
            {...(korean && { draft: (input: { title: string; body: string }) => draftKoreanReading(input, vocab) })}
            onDraft={(draft) => {
              // Applied to the lesson as it is now: the draft arrives after the engine has loaded
              patch((current) => {
                const base = current.dialogue ?? emptyReading()
                return {
                  dialogue: {
                    ...base,
                    title: { ...draft.title, translation: base.title.translation },
                    ...(draft.paragraphs && { paragraphs: draft.paragraphs }),
                  },
                }
              })
            }}
          />
        )}
        <div className="flex flex-wrap gap-2">
          {!showInput && (
            <Button variant="secondary" onClick={() => setAdding(true)}>
              {dialogue ? text.course.lesson.replaceDialogue : text.course.lesson.addDialogue}
            </Button>
          )}
          {dialogue && (
            <Button
              variant="danger-quiet"
              onClick={() => {
                setAdding(false)
                patch({ dialogue: null })
              }}
            >
              {text.course.lesson.removeDialogue}
            </Button>
          )}
        </div>
      </section>
            </>
          ) },
          { id: 'questions', label: `${text.course.lesson.questionsTab} (${lesson.questions.length})`, panel: (
            <>
      <LessonQuestions questions={lesson.questions} dialogue={lesson.dialogue} onChange={(questions) => patch({ questions })} language={language} />
            </>
          ) },
          // Grammar notes are Chinese ones
          ...(korean ? [] : [{ id: 'grammar', label: `${text.course.lesson.grammar} (${lesson.grammar.length})`, panel: (
            <>
      <section aria-label={text.course.lesson.grammar} className="flex flex-col gap-1">
        <h3 className="text-lg font-semibold">{text.course.lesson.grammar}</h3>
        {lesson.grammar.length > 0 && (
          <ul aria-label={text.course.lesson.grammarAttached} className="flex flex-col gap-1">
            {lesson.grammar.map((slug) => (
              <li key={slug} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-1.5">
                <span className={`min-w-0 ${isValidSlug(slug) ? '' : 'text-danger'}`}>
                  {notes.get(slug) || slug} <span className="text-sm text-ink-muted">({slug})</span>
                </span>
                <Button variant="danger-quiet" aria-label={text.course.lesson.grammarRemove(slug)} onClick={() => patch((c) => ({ grammar: c.grammar.filter((g) => g !== slug) }))}>
                  ✕
                </Button>
              </li>
            ))}
          </ul>
        )}
        <label htmlFor={`${id}-grammar`} className="mt-2 font-medium">
          {text.course.lesson.grammarAdd}
        </label>
        <div className="flex gap-2">
          <input
            id={`${id}-grammar`}
            list={`${id}-slugs`}
            value={newSlug}
            autoComplete="off"
            onChange={(event) => setNewSlug(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                addSlug()
              }
            }}
            className={inputClasses}
          />
          <Button variant="secondary" disabled={newSlug.trim() === ''} onClick={addSlug}>
            {text.course.lesson.grammarAddButton}
          </Button>
        </div>
        <datalist id={`${id}-slugs`}>
          {[...notes].map(([slug, title]) => (
            <option key={slug} value={slug}>
              {title}
            </option>
          ))}
        </datalist>
        {(slugError || invalid.length > 0) && (
          <p role="alert" className="text-sm text-danger">
            {text.course.lesson.grammarInvalid(slugError ?? invalid.join(', '))}
          </p>
        )}
        {unknown.length > 0 && <p className="text-sm text-ink-muted">{text.course.lesson.grammarUnknown(unknown.join(', '))}</p>}
      </section>
            </>
          ) }]),
        ]}
      />
    </section>
  )
}
