import { courseLanguage, type CourseContent, type LessonContent, type LessonQuestion, type LessonSentence } from '../../../../src/features/content/course.ts'
import { draftKoreanSentence } from './koreanDraft.ts'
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
  /** What the writer should know before ticking it. */
  warning?: string
  /** The lines of the note it answers. */
  lines: number[]
}

const t = text.course.revise
const HAN = /\p{Script=Han}/u
const bare = (id: string) => id.replace(/^(word|char):/, '')
const textOf = (s: ReadingContentSentence) => s.words.map((w) => w.text).join('')
const PINYIN = /^[\p{L}\p{M}\s'’]+$/u
/** Spaces count only between Latin letters or digits ("Tom Smith"); next to hanzi they are stray. */
const spaced = (s: string) => s.trim().replace(/\s+/g, ' ').replace(/(?<![\p{Script=Latin}\p{N}]) | (?![\p{Script=Latin}\p{N}])/gu, '')
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const lessonsOf = (course: CourseContent) => course.chapters.flatMap((c) => c.lessons)

// --- A lesson as fields ------------------------------------------------------

const splitOf = (s: ReadingContentSentence) =>
  s.words.map((w) => [w.text, ...(w.pinyin || w.meaning?.vi ? [w.pinyin ?? ''] : []), ...(w.meaning?.vi ? [w.meaning.vi] : [])].join('=')).join(' | ')

/** Reads a split back; `null` unless it is the same sentence with the right pinyin on every word. */
function readSplit(value: string, sentence: ReadingContentSentence): ReadingContentWord[] | null {
  // A word takes the meaning of the one that stood in its place, or one all its namesakes shared
  const solid = (zh: string) => zh.replace(/\s+/g, '').length
  let at = 0
  const old = sentence.words.map((word) => ({ word, start: (at += solid(word.text)) - solid(word.text) }))
  const meaningOf = (zh: string, start: number) => {
    const before = old.filter((o) => o.word.text.trim() === zh)
    const here = before.find((o) => o.start === start) ?? (before.every((o) => same(o.word.meaning, before[0]!.word.meaning)) ? before[0] : undefined)
    return here?.word.meaning
  }
  let start = 0
  const words: ReadingContentWord[] = []
  for (const part of value.split('|')) {
    const [zh = '', pinyin = '', ...meaning] = part.split('=').map((x) => x.trim())
    if (zh === '') continue
    const vi = meaning.join('=')
    const before = meaningOf(zh, start)
    start += solid(zh)
    words.push({ text: zh, ...(pinyin !== '' && { pinyin }), ...(vi !== '' ? { meaning: { ...before, vi } } : before && { meaning: before }) })
  }
  if (spaced(words.map((w) => w.text).join('')) !== spaced(textOf(sentence))) return null
  return words.some((w) => wordPinyinProblem(w) !== null || (w.pinyin !== undefined && !PINYIN.test(w.pinyin))) ? null : words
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
/** `korean`: the course is Korean (a lesson may have no vocabulary yet, so it is not told by its own). */
export function lessonFields(lesson: LessonContent, korean = lesson.vocab !== undefined): { fields: ReviseField[]; tooLong: string[] } {
  const all: ReviseField[] = [{ id: 'title', kind: 'vi', label: t.title, value: lesson.title.vi }]
  for (const id of lesson.words) all.push({ id: `m:${id}`, kind: 'vi', label: t.meaning(bare(id)), value: lesson.meanings?.[id]?.vi ?? '' })
  // A Korean lesson: its own vocabulary's meanings (a word written twice once), and its sentences without a word split
  const listed = new Set<string>()
  for (const word of lesson.vocab ?? []) if (word.text.trim() !== '' && !listed.has(word.text) && listed.add(word.text)) all.push({ id: `v:${word.text}`, kind: 'vi', label: t.meaning(word.text), value: word.meaning.vi })
  for (const { key, name, sentence } of places(lesson)) {
    all.push({ id: `${key}:zh`, kind: 'zh', label: t.zh(name), value: textOf(sentence) })
    // "|" and "=" are the split's own marks
    if (!korean && !sentence.words.some((w) => /[|=]/.test(w.text + (w.meaning?.vi ?? '')))) all.push({ id: `${key}:words`, kind: 'words', label: t.words(name), value: splitOf(sentence) })
    all.push({ id: `${key}:vi`, kind: 'vi', label: t.vi(name), value: sentence.translation.vi })
  }
  lesson.questions.forEach((q, i) => {
    all.push({ id: `q${i}:prompt`, kind: 'vi', label: t.prompt(i + 1), value: q.prompt.vi })
    q.options.forEach((o, k) => all.push({ id: `q${i}:o${k}`, kind: 'vi', label: t.option(i + 1, k + 1), value: o.vi }))
    all.push({ id: `q${i}:answer`, kind: 'answer', label: t.answer(i + 1), value: q.options[q.answer]!.vi, options: q.options.map((o) => o.vi) })
  })
  const fits = (f: ReviseField) => [f.value, ...(f.options ?? [])].every((v) => v.length <= REVISE_LIMITS.value) && f.label.length <= REVISE_LIMITS.label && f.id.length <= REVISE_LIMITS.id
  return { fields: all.filter(fits), tooLong: all.filter((f) => !fits(f)).map((f) => f.label) }
}

// --- What to ask -------------------------------------------------------------

const noteLines = (note: string) => [
  ...new Set(
    note
      .split('\n')
      .map((line) => line.trim().replace(/^[-•]\s*/, ''))
      .filter((line) => line !== '' && line !== text.aiReview.notePrefix),
  ),
]

/** Whether `title` stands in the line as a whole, not inside another word. */
const names = (line: string, title: string, at = line.indexOf(title)) =>
  at >= 0 && !/[\p{L}\p{M}\p{N}]$/u.test(line.slice(0, at)) && !/^[\p{L}\p{M}\p{N}]/u.test(line.slice(at + title.length))

/** The note's lines by the lessons they name; the others concern any lesson. A short title ("Ăn") counts only at the start. */
export function splitNote(note: string, lessons: readonly LessonContent[]): { own: Map<string, string[]>; general: string[] } {
  const own = new Map<string, string[]>()
  const general: string[] = []
  // Longest first, each taken out of the line: "Chào" is not named by "Chào hỏi"
  const titles = [...new Set(lessons.map((l) => l.title.vi.trim()))].filter((title) => title !== '').toSorted((a, b) => b.length - a.length)
  for (const line of noteLines(note)) {
    let rest = line
    const named = titles.filter((title) => {
      if (!names(rest, title) || (title.length < 6 && !line.startsWith(title))) return false
      rest = rest.replace(title, '\n')
      return true
    })
    if (named.length === 0) general.push(line)
    for (const l of lessons) if (named.includes(l.title.vi.trim())) own.set(l.id, [...(own.get(l.id) ?? []), line])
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
    const named = own.get(lesson.id)
    const sent: string[] = []
    // Chosen though nothing names it: the writer sees a link the titles don't show, so all of the note goes
    for (const line of named ? [...general, ...named] : noteLines(note)) {
      if ([...sent, line].join('\n').length <= REVISE_LIMITS.note) sent.push(line)
      else notSent.add(line)
    }
    if (sent.length === 0) continue
    const { fields, tooLong: over } = lessonFields(lesson, courseLanguage(course) === 'ko')
    tooLong.push(...over.map((label) => `${lesson.title.vi} · ${label}`))
    // Each part is asked about the whole dialogue: a question is checked against it
    const turns = lesson.dialogue?.paragraphs.map((p) => `${p.speaker ? `${textOf(p.speaker)}: ` : ''}${p.sentences.map(textOf).join('')}`) ?? []
    const context = turns.join('\n').length <= REVISE_LIMITS.context ? turns : []
    const batches: ReviseField[][] = [[]]
    for (const field of fields) {
      const batch = batches.at(-1)!
      if (batch.length === REVISE_LIMITS.fields || reviseSize([...batch, field]) > REVISE_LIMITS.total) batches.push([field])
      else batch.push(field)
    }
    batches.forEach((batch, i) =>
      calls.push({ lessonId: lesson.id, ...(courseLanguage(course) === 'ko' && { language: 'ko' as const }), lesson: lesson.title.vi.slice(0, REVISE_LIMITS.lesson), note: sent, ...(batches.length > 1 && { part: `${i + 1}/${batches.length}`, ...(context.length > 0 && { context }) }), fields: batch }),
    )
  }
  return { calls, notSent: [...notSent], tooLong }
}

// --- What came back ----------------------------------------------------------

/** A change AI wrote in a form that can't be used. */
export type Dropped = Pick<Proposal, 'label' | 'why' | 'lines'> & { value: string }

/** Latin letters where there were none are pinyin or an explanation; a Latin name may become another. */
const isSentence = (value: string, before: string) => {
  // A Korean sentence stays Hangul, with no hanzi
  if (/\p{Script=Hangul}/u.test(before)) return /\p{Script=Hangul}/u.test(value) && !HAN.test(value)
  const latin = (s: string) => /\p{Script=Latin}/u.test(s)
  return !HAN.test(before) || (HAN.test(value) && (latin(before) || !latin(value)))
}

/** AI's changes that make sense for this lesson; `dropped`: those that do not. */
export function toProposals(lesson: LessonContent, fields: readonly ReviseField[], changes: ReviseReply['changes']): { proposals: Proposal[]; dropped: Dropped[] } {
  const byId = new Map(fields.map((f) => [f.id, f]))
  const values = new Map(changes.map((c) => [c.id, c.value.replace(/\s+/g, ' ').trim()]))
  const sentences = new Map(places(lesson).map((p) => [p.key, p.sentence]))
  const proposals: Proposal[] = []
  const dropped: Dropped[] = []
  for (const change of changes) {
    const field = byId.get(change.id)
    if (!field) continue
    const value = values.get(change.id)!
    const [place = '', part = ''] = field.id.startsWith('m:') ? [] : field.id.split(':')
    const sentence = sentences.get(place)
    const question = lesson.questions[Number(/^q(\d+)$/.exec(place)?.[1])]
    const proposal: Proposal = { lessonId: lesson.id, fieldId: field.id, kind: field.kind, label: field.label, from: field.value, to: value, why: change.why, lines: change.lines }
    const drop = () => void dropped.push({ label: field.label, value, why: change.why, lines: change.lines })
    if (field.kind === 'zh') {
      if (!isSentence(value, field.value)) {
        drop()
        continue
      }
      if (sentence) {
        const blank = blankOf(sentence)
        const times = (word: string) => sentence.words.filter((w) => w.text === word)
        const unsure = [...new Set(sentence.words.map((w) => w.text))].filter((word) => value.includes(word) && times(word).some((w) => !same(w.meaning, times(word)[0]!.meaning)))
        const warnings = [...(blank && (!value.includes(blank) || times(blank).length > 1) ? [t.losesBlank(blank)] : []), ...(unsure.length > 0 ? [t.losesMeaning(unsure.join(', '))] : [])]
        if (warnings.length > 0) proposal.warning = warnings.join(' ')
      }
    } else if (field.kind === 'words') {
      // A new sentence is split anew
      const rewritten = values.get(`${place}:zh`)
      if (rewritten !== undefined && isSentence(rewritten, byId.get(`${place}:zh`)?.value ?? '')) continue
      const words = sentence && readSplit(value, sentence)
      if (!words) {
        drop()
        continue
      }
      // As it will be saved: a meaning AI left out stays
      proposal.to = splitOf({ ...sentence, words })
      if (proposal.to === proposal.from) continue
      const blank = blankOf(sentence)
      if (blank && withWords(sentence as LessonSentence, words).blank === undefined) proposal.warning = t.losesBlank(blank)
    } else if (field.kind === 'answer') {
      const after = (field.options ?? []).map((option, k) => values.get(`${place}:o${k}`) ?? option)
      if (![...after, ...(field.options ?? [])].includes(value)) {
        drop()
        continue
      }
    } else if (question && part === `o${question.answer}`) proposal.warning = t.isAnswer
    if (proposal.to !== proposal.from) proposals.push(proposal)
  }
  return { proposals, dropped }
}

export interface LineOutcome {
  text: string
  /** `ok`: nothing is wrong there. `not_found`: no part of the lessons had it. `unread`: the run stopped before it. */
  status: 'ok' | 'manual' | 'not_found' | 'unread'
  why: string
}

type Answered = { call: ReviseCall; reply: ReviseReply; proposals: readonly Pick<Proposal, 'lines'>[]; dropped: readonly Pick<Dropped, 'lines'>[] }

/**
 * What is left of each line of the note beside its proposals, once each. A line may have gone to several lessons,
 * and to each part of a long one: work by hand or an unread part in one place shows even if another has a proposal.
 */
export function lineOutcomes(answered: readonly Answered[], unread: readonly ReviseCall[]): LineOutcome[] {
  const calls = [...answered.map((a) => a.call), ...unread]
  return [...new Set(calls.flatMap((call) => call.note))].flatMap((line): LineOutcome[] => {
    const about = (a: Answered) => (items: readonly { lines: number[] }[]) => items.some((item) => item.lines.some((n) => a.call.note[n - 1] === line))
    const said = (status: ReviseReply['lines'][number]['status']) =>
      answered.flatMap(({ call, reply }) => reply.lines.filter((l) => l.status === status && call.note[l.line - 1] === line).map((l) => ({ lesson: call.lesson, why: l.why })))
    const manual = said('manual')
    if (manual.length > 0) {
      const several = new Set(calls.filter((call) => call.note.includes(line)).map((call) => call.lessonId)).size > 1
      return [{ text: line, status: 'manual', why: [...new Set(manual.map(({ lesson, why }) => (several ? `${lesson}: ${why}` : why)))].join(' ') }]
    }
    if (unread.some((call) => call.note.includes(line))) return [{ text: line, status: 'unread', why: '' }]
    // Those are listed themselves, with this line
    if (answered.some((a) => about(a)(a.proposals) || about(a)(a.dropped))) return []
    const ok = said('ok')[0]
    return [ok ? { text: line, status: 'ok', why: ok.why } : { text: line, status: 'not_found', why: '' }]
  })
}

/** Old and new as the writer reads them; of a split, only the words that differ. */
export function showChange({ kind, from, to }: Proposal): { from: string; to: string } {
  if (kind !== 'words') return { from, to }
  const [a, b] = [from, to].map((split) => split.split('|').map((word) => word.trim())) as [string[], string[]]
  const shared = (x: string[], y: string[]) => {
    const at = x.findIndex((word, i) => word !== y[i])
    return at < 0 ? x.length : at
  }
  const head = shared(a, b)
  const tail = shared(a.slice(head).toReversed(), b.slice(head).toReversed())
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

/** The word left blank in a sentence, if any. */
const blankOf = (sentence: ReadingContentSentence): string | undefined => {
  const { blank } = sentence as LessonSentence
  return blank === undefined ? undefined : sentence.words[blank]?.text
}

function withWords<T extends ReadingContentSentence>(sentence: T, words: ReadingContentWord[]): T {
  const word = blankOf(sentence)
  if (word === undefined) return { ...sentence, words }
  const { blank: _, ...rest } = sentence as LessonSentence
  // The blank follows its word. With the word gone, or a different number of times there, the teacher picks again
  const at = words.flatMap((w, i) => (w.text === word ? [i] : []))
  const before = sentence.words.flatMap((w, i) => (w.text === word ? [i] : []))
  const sure = at.length === before.length && (at.length === 1 || spaced(words.map((w) => w.text).join('')) === spaced(textOf(sentence)))
  return { ...rest, words, ...(sure && { blank: at[before.indexOf((sentence as LessonSentence).blank!)] }) } as unknown as T
}

/** New words with what is still sure of the old ones: a meaning (or, with no new one, a pinyin) all of them shared. */
function keepKnown(words: ReadingContentWord[], old: readonly ReadingContentWord[]): ReadingContentWord[] {
  return words.map((word) => {
    const before = old.filter((w) => w.text === word.text)
    const [first] = before
    if (!first) return word
    const pinyin = word.pinyin ?? (before.every((w) => w.pinyin === first.pinyin) ? first.pinyin : undefined)
    const meaning = before.every((w) => same(w.meaning, first.meaning)) ? first.meaning : undefined
    // A Korean word keeps the base the new split linked it to
    return { text: word.text, ...(word.base && { base: word.base }), ...(pinyin && { pinyin }), ...(meaning && { meaning }) }
  })
}

const applySentence = <T extends ReadingContentSentence>(sentence: T, part: string, to: string, build: BuildSentence): T => {
  if (part === 'vi') return { ...sentence, translation: { ...sentence.translation, vi: to } }
  if (part === 'words') return withWords(sentence, readSplit(to, sentence) ?? sentence.words)
  return withWords(sentence, keepKnown(build(to).words, sentence.words))
}

const repeats = (q: LessonQuestion) => q.options.length - new Set(q.options.map((o) => o.vi.trim().toLowerCase())).size

/** All accepted changes to one question together, so they don't get in each other's way. Returns those that apply. */
function applyQuestion(question: LessonQuestion, accepted: Proposal[]): { question: LessonQuestion; applied: Proposal[] } {
  const to = (part: string) => accepted.find((p) => p.fieldId.endsWith(`:${part}`))?.to
  const options = question.options.map((o, k) => ({ ...o, vi: to(`o${k}`) ?? o.vi }))
  const texts = options.map((o) => o.vi)
  const right = question.options[question.answer]!.vi
  const asked = to('answer')
  // The answer is a text: the option that reads so in the end. Unasked, it follows its text if that moved
  const moved = texts[question.answer] !== right && texts.includes(right) ? texts.indexOf(right) : question.answer
  const answer = asked !== undefined && texts.includes(asked) ? texts.indexOf(asked) : moved
  const next = { ...question, prompt: { ...question.prompt, vi: to('prompt') ?? question.prompt.vi }, options, answer }
  if (repeats(next) > repeats(question)) {
    const prompt = accepted.filter((p) => p.fieldId.endsWith(':prompt'))
    return prompt.length === accepted.length ? { question, applied: [] } : applyQuestion(question, prompt)
  }
  return { question: next, applied: accepted.filter((p) => p.kind !== 'answer' || texts.includes(p.to)) }
}

/** The lesson with one proposal applied (not for questions, see applyQuestion). */
function applyOne(lesson: LessonContent, p: Proposal, chineseBuild: BuildSentence, korean: boolean): LessonContent {
  if (p.fieldId === 'title') return { ...lesson, title: { ...lesson.title, vi: p.to } }
  if (p.fieldId.startsWith('v:')) {
    const word = p.fieldId.slice(2)
    return { ...lesson, vocab: (lesson.vocab ?? []).map((w) => (w.text === word ? { ...w, meaning: { ...w.meaning, vi: p.to } } : w)) }
  }
  // A Korean sentence is split by its spaces and linked to the vocabulary, not drafted with pinyin
  const build: BuildSentence = korean ? (text) => draftKoreanSentence(text, lesson.vocab ?? []) : chineseBuild
  if (p.fieldId.startsWith('m:')) {
    const id = p.fieldId.slice(2) as StudyItemId
    return { ...lesson, meanings: { ...lesson.meanings, [id]: { ...lesson.meanings?.[id], vi: p.to } } }
  }
  const [place = '', part = ''] = p.fieldId.split(':')
  const example = /^s(\d+)$/.exec(place)
  if (example) return { ...lesson, sentences: lesson.sentences.map((s, i) => (i === Number(example[1]) ? applySentence(s, part, p.to, build) : s)) }
  return lesson.dialogue ? { ...lesson, dialogue: updateSentence(lesson.dialogue, place as SentenceKey, (s) => applySentence(s, part, p.to, build)) } : lesson
}

/**
 * Applies the accepted proposals to the course as it is now. Skipped: a field that changed since AI was asked,
 * and an option or answer that no longer fits its question. `lostBlanks`: applied, but the sentence's blank is gone.
 */
export function applyChanges(course: CourseContent, accepted: readonly Proposal[], build: BuildSentence): { course: CourseContent; applied: Proposal[]; skipped: Proposal[]; lostBlanks: Proposal[] } {
  const korean = courseLanguage(course) === 'ko'
  let next = course
  const applied: Proposal[] = []
  const lostBlanks: Proposal[] = []
  const blanks = (lesson: LessonContent) => lesson.sentences.filter((s) => s.blank !== undefined).length
  for (const { id } of lessonsOf(course)) {
    let lesson = lessonsOf(next).find((l) => l.id === id)!
    const current = new Map(lessonFields(lesson, korean).fields.map((f) => [f.id, f.value]))
    const fresh = accepted.filter((p) => p.lessonId === id && current.get(p.fieldId) === p.from)
    const questions = new Set(fresh.flatMap((p) => /^q\d+(?=:)/.exec(p.fieldId) ?? []))
    for (const place of questions) {
      const index = Number(place.slice(1))
      const result = applyQuestion(lesson.questions[index]!, fresh.filter((p) => p.fieldId.startsWith(`${place}:`)))
      lesson = { ...lesson, questions: lesson.questions.map((q, i) => (i === index ? result.question : q)) }
      applied.push(...result.applied)
    }
    for (const p of fresh.filter((x) => !/^q\d+:/.test(x.fieldId))) {
      // Two changes to one sentence: the second must still be about what is there
      if (p.kind === 'words' && lessonFields(lesson, korean).fields.find((f) => f.id === p.fieldId)?.value !== p.from) continue
      const changed = applyOne(lesson, p, build, korean)
      if (blanks(changed) < blanks(lesson)) lostBlanks.push(p)
      lesson = changed
      applied.push(p)
    }
    next = updateLesson(next, lesson)
  }
  return { course: next, applied, skipped: accepted.filter((p) => !applied.includes(p)), lostBlanks }
}
