import { hasDuplicateOptions, type CourseContent, type LessonContent, type LessonSentence } from '../../../../src/features/content/course.ts'
import { wordPinyinProblem, type ReadingContentSentence, type ReadingContentWord } from '../../../../src/features/content/reading.ts'
import type { StudyItemId } from '../../../../src/features/dictionary/studyItem.ts'
import { REVISE_LIMITS, reviseSize, type ReviseField, type ReviseReply, type ReviseRequest } from '../../../../supabase/functions/ai-fill/revise.ts'
import { sentenceKeys } from '../../ai/aiFill.ts'
import { text } from '../../text.ts'
import { getSentence, updateSentence, type SentenceKey } from '../reading/readingEdits.ts'
import { updateLesson } from './courseEdits.ts'

/** Builds a sentence from new Chinese text: word split and pinyin (draftSentence in the app). */
export type BuildSentence = (zh: string) => ReadingContentSentence

/** A change AI proposes, checked and ready to show. */
export interface Proposal {
  lessonId: string
  fieldId: string
  kind: ReviseField['kind']
  label: string
  from: string
  to: string
  why: string
  /** Only for an answer: its place among the options. */
  option?: number
}

const t = text.course.revise
const HAN = /\p{Script=Han}/u
const bare = (id: string) => id.replace(/^(word|char):/, '')
const textOf = (s: ReadingContentSentence) => s.words.map((w) => w.text).join('')
const noSpace = (s: string) => s.replace(/\s+/g, '')
const lessonsOf = (course: CourseContent) => course.chapters.flatMap((c) => c.lessons)

// --- A lesson as fields ------------------------------------------------------

const splitOf = (s: ReadingContentSentence) =>
  s.words.map((w) => [w.text, ...(w.pinyin || w.meaning?.vi ? [w.pinyin ?? ''] : []), ...(w.meaning?.vi ? [w.meaning.vi] : [])].join('=')).join(' | ')

/** Reads a split back; `null` unless it is the same sentence with the right pinyin on every word. */
function readSplit(value: string, sentence: ReadingContentSentence): ReadingContentWord[] | null {
  const old = new Map(sentence.words.map((w) => [w.text, w]))
  const words: ReadingContentWord[] = []
  for (const part of value.split('|')) {
    const [zh = '', pinyin = '', ...meaning] = part.split('=').map((x) => x.trim())
    if (zh === '') continue
    const vi = meaning.join('=')
    const before = old.get(zh)?.meaning
    words.push({ text: zh, ...(pinyin !== '' && { pinyin }), ...(vi !== '' ? { meaning: { ...before, vi } } : before && { meaning: before }) })
  }
  if (noSpace(words.map((w) => w.text).join('')) !== noSpace(textOf(sentence))) return null
  return words.some((w) => wordPinyinProblem(w) !== null) ? null : words
}

/** Where the sentences of a lesson are: `s0` for the examples, else a key of the dialogue. */
function places(lesson: LessonContent): { key: string; name: string; sentence: ReadingContentSentence }[] {
  const out = lesson.sentences.map((sentence, i) => ({ key: `s${i}`, name: t.sentence(i + 1), sentence }))
  const dialogue = lesson.dialogue
  if (!dialogue) return out
  for (const key of sentenceKeys(dialogue).filter((k) => !k.startsWith('q'))) {
    const sentence = getSentence(dialogue, key)
    const [paragraph, line] = key.slice(1).split('-')
    const name = key === 'title' ? t.dialogueTitle : line === 'speaker' ? t.speaker(Number(paragraph) + 1) : t.line(Number(paragraph) + 1, Number(line) + 1)
    if (sentence) out.push({ key, name, sentence })
  }
  return out
}

/** Every field of a lesson AI may change, and the labels of those too long to send. */
export function lessonFields(lesson: LessonContent): { fields: ReviseField[]; tooLong: string[] } {
  const all: ReviseField[] = [{ id: 'title', kind: 'vi', label: t.title, value: lesson.title.vi }]
  for (const id of lesson.words) all.push({ id: `m:${id}`, kind: 'vi', label: t.meaning(bare(id)), value: lesson.meanings?.[id]?.vi ?? '' })
  for (const { key, name, sentence } of places(lesson)) {
    all.push({ id: `${key}:zh`, kind: 'zh', label: t.zh(name), value: textOf(sentence) })
    // "|" and "=" are the split's own marks
    if (!/[|=]/.test(textOf(sentence))) all.push({ id: `${key}:words`, kind: 'words', label: t.words(name), value: splitOf(sentence) })
    all.push({ id: `${key}:vi`, kind: 'vi', label: t.vi(name), value: sentence.translation.vi })
  }
  lesson.questions.forEach((q, i) => {
    all.push({ id: `q${i}:prompt`, kind: 'vi', label: t.prompt(i + 1), value: q.prompt.vi })
    q.options.forEach((o, k) => all.push({ id: `q${i}:o${k}`, kind: 'vi', label: t.option(i + 1, k + 1), value: o.vi }))
    all.push({ id: `q${i}:answer`, kind: 'answer', label: t.answer(i + 1), value: q.options[q.answer]!.vi, options: q.options.map((o) => o.vi) })
  })
  const fits = (f: ReviseField) => f.value.length <= REVISE_LIMITS.value && f.label.length <= REVISE_LIMITS.label && f.id.length <= REVISE_LIMITS.id
  return { fields: all.filter(fits), tooLong: all.filter((f) => !fits(f)).map((f) => f.label) }
}

// --- What to ask -------------------------------------------------------------

/** The note's lines by the lesson they start with (as AI review writes them); the others concern any lesson. */
export function splitNote(note: string, lessons: readonly LessonContent[]): { own: Map<string, string[]>; general: string[] } {
  const own = new Map<string, string[]>()
  const general: string[] = []
  for (const raw of note.split('\n')) {
    const line = raw.trim().replace(/^[-•]\s*/, '')
    if (line === '' || line === text.aiReview.notePrefix) continue
    const titles = lessons.map((l) => l.title.vi.trim()).filter((title) => title !== '' && line.startsWith(title) && !/^[\p{L}\p{M}\p{N}]/u.test(line.slice(title.length)))
    const title = titles.toSorted((a, b) => b.length - a.length)[0]
    if (title === undefined) {
      general.push(line)
      continue
    }
    for (const l of lessons) if (l.title.vi.trim() === title) own.set(l.id, [...(own.get(l.id) ?? []), line])
  }
  return { own, general }
}

export type ReviseCall = ReviseRequest & { lessonId: string }

/** The requests for the chosen lessons, in order. `notSent`: note lines over the limit; `tooLong`: fields over it. */
export function planRevise(course: CourseContent, note: string, chosen: ReadonlySet<string>): { calls: ReviseCall[]; notSent: string[]; tooLong: string[] } {
  const lessons = lessonsOf(course)
  const { own, general } = splitNote(note, lessons)
  const calls: ReviseCall[] = []
  const notSent = new Set<string>()
  const tooLong: string[] = []
  for (const lesson of lessons) {
    if (!chosen.has(lesson.id)) continue
    let sent = ''
    for (const line of [...general, ...(own.get(lesson.id) ?? [])]) {
      const longer = sent === '' ? line : `${sent}\n${line}`
      if (longer.length <= REVISE_LIMITS.note) sent = longer
      else notSent.add(line)
    }
    if (sent === '') continue
    const { fields, tooLong: over } = lessonFields(lesson)
    tooLong.push(...over.map((label) => `${lesson.title.vi} · ${label}`))
    const batches: ReviseField[][] = [[]]
    for (const field of fields) {
      const batch = batches.at(-1)!
      if (batch.length === REVISE_LIMITS.fields || reviseSize([...batch, field]) > REVISE_LIMITS.total) batches.push([field])
      else batch.push(field)
    }
    batches.forEach((batch, i) =>
      calls.push({ lessonId: lesson.id, lesson: lesson.title.vi.slice(0, REVISE_LIMITS.lesson), note: sent, ...(batches.length > 1 && { part: `${i + 1}/${batches.length}` }), fields: batch }),
    )
  }
  return { calls, notSent: [...notSent], tooLong }
}

// --- What came back ----------------------------------------------------------

/** AI's changes that make sense for this lesson; the rest is dropped. */
export function toProposals(lesson: LessonContent, fields: readonly ReviseField[], changes: ReviseReply['changes']): Proposal[] {
  const byId = new Map(fields.map((f) => [f.id, f]))
  const values = new Map(changes.map((c) => [c.id, c.value]))
  const sentences = new Map(places(lesson).map((p) => [p.key, p.sentence]))
  return changes.flatMap((change): Proposal[] => {
    const field = byId.get(change.id)
    if (!field) return []
    const proposal: Proposal = { lessonId: lesson.id, fieldId: field.id, kind: field.kind, label: field.label, from: field.value, to: change.value, why: change.why }
    const [place = '', part] = field.id.split(/:(?=[^:]*$)/)
    if (field.kind === 'zh') return HAN.test(change.value) ? [proposal] : []
    if (field.kind === 'words') {
      // A new sentence is split anew
      const sentence = sentences.get(place)
      return part === 'words' && sentence && !values.has(`${place}:zh`) && readSplit(change.value, sentence) ? [proposal] : []
    }
    if (field.kind === 'answer') {
      const options = field.options ?? []
      const option = options.includes(change.value) ? options.indexOf(change.value) : options.findIndex((_, k) => values.get(`${place}:o${k}`) === change.value)
      return option < 0 ? [] : [{ ...proposal, option }]
    }
    return [proposal]
  })
}

/** Old and new as the writer reads them; of a split, only the words that differ. */
export function showChange({ kind, from, to }: Proposal): { from: string; to: string } {
  if (kind !== 'words') return { from, to }
  const [a, b] = [from, to].map((split) => split.split('|').map((word) => word.trim())) as [string[], string[]]
  const same = (x: string[], y: string[]) => {
    const at = x.findIndex((word, i) => word !== y[i])
    return at < 0 ? x.length : at
  }
  const head = same(a, b)
  const tail = same(a.slice(head).toReversed(), b.slice(head).toReversed())
  const show = (words: string[]) =>
    words
      .slice(head, words.length - tail)
      .map((word) => {
        const [zh, pinyin, ...meaning] = word.split('=')
        return [zh, pinyin, meaning.length > 0 && `(${meaning.join('=')})`].filter(Boolean).join(' ')
      })
      .join(' · ')
  return { from: show(a), to: show(b) }
}

const withWords = <T extends ReadingContentSentence>(sentence: T, words: ReadingContentWord[]): T => {
  const { blank } = sentence as LessonSentence
  if (blank === undefined) return { ...sentence, words }
  const { blank: _, ...rest } = sentence as LessonSentence
  const word = sentence.words[blank]?.text
  // The blank follows its word; with the word gone or repeated, the teacher picks again
  const at = words.flatMap((w, i) => (w.text === word ? [i] : []))
  return { ...rest, words, ...(at.length === 1 && { blank: at[0] }) } as unknown as T
}

/** The lesson with one proposal applied; `null` when that can't be done. */
function applyOne(lesson: LessonContent, p: Proposal, build: BuildSentence): LessonContent | null {
  if (p.fieldId === 'title') return { ...lesson, title: { ...lesson.title, vi: p.to } }
  if (p.fieldId.startsWith('m:')) {
    const id = p.fieldId.slice(2) as StudyItemId
    return { ...lesson, meanings: { ...lesson.meanings, [id]: { ...lesson.meanings?.[id], vi: p.to } } }
  }
  const [place = '', part = ''] = p.fieldId.split(':')
  const asked = /^q(\d+)$/.exec(place)
  if (asked) {
    const index = Number(asked[1])
    const question = lesson.questions[index]
    if (!question) return null
    const next =
      part === 'prompt' ? { ...question, prompt: { ...question.prompt, vi: p.to } }
      : part === 'answer' ? { ...question, answer: p.option! }
      : { ...question, options: question.options.map((o, k) => (`o${k}` === part ? { ...o, vi: p.to } : o)) }
    return hasDuplicateOptions(next) ? null : { ...lesson, questions: lesson.questions.map((q, i) => (i === index ? next : q)) }
  }
  const edit = <T extends ReadingContentSentence>(sentence: T): T => {
    if (part === 'vi') return { ...sentence, translation: { ...sentence.translation, vi: p.to } }
    if (part === 'words') return withWords(sentence, readSplit(p.to, sentence) ?? sentence.words)
    const old = new Map(sentence.words.map((w) => [w.text, w]))
    return withWords(sentence, build(p.to).words.map((w) => old.get(w.text) ?? w))
  }
  const example = /^s(\d+)$/.exec(place)
  if (example) return { ...lesson, sentences: lesson.sentences.map((s, i) => (i === Number(example[1]) ? edit(s) : s)) }
  return lesson.dialogue && { ...lesson, dialogue: updateSentence(lesson.dialogue, place as SentenceKey, edit) }
}

/** Applies the accepted proposals to the course as it is now; a field that changed since AI was asked is skipped. */
export function applyChanges(course: CourseContent, accepted: readonly Proposal[], build: BuildSentence): { course: CourseContent; applied: Proposal[]; skipped: Proposal[] } {
  let next = course
  const applied: Proposal[] = []
  // Answers first: they go by place, and a changed option would look like an edit of the answer
  for (const p of accepted.toSorted((a, b) => Number(b.kind === 'answer') - Number(a.kind === 'answer'))) {
    const lesson = lessonsOf(next).find((l) => l.id === p.lessonId)
    if (!lesson || lessonFields(lesson).fields.find((f) => f.id === p.fieldId)?.value !== p.from) continue
    const changed = applyOne(lesson, p, build)
    if (!changed) continue
    next = updateLesson(next, changed)
    applied.push(p)
  }
  return { course: next, applied, skipped: accepted.filter((p) => !applied.includes(p)) }
}
