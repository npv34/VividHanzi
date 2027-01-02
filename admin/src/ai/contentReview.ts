import type { LessonContent, LessonQuestion, LessonSentence } from '../../../src/features/content/course.ts'
import { courseLanguage, parseCourseContent, type CourseContent } from '../../../src/features/content/course.ts'
import type { LectureBlock } from '../../../src/features/content/lecture.ts'
import { isRecord } from '../../../src/lib/guards.ts'
import { parseReadingContent, type ReadingContent, type ReadingContentSentence, type ReadingContentWord } from '../../../src/features/content/reading.ts'
import { parseTopicSetContent } from '../../../src/features/content/topicSet.ts'
import { CALL_MAX_CHARS, CALL_MAX_UNITS, UNIT_MAX_CHARS, type ReviewResult, type ReviewUnit, type ReviewUnitKind } from '../../../supabase/functions/ai-fill/contentReview.ts'
import { contentTitle, type ContentRow } from '../content/contentApi.ts'
import { text } from '../text.ts'
import { labelFor, type ReviewLabel, type StoredReview } from './grammarReview.ts'

export interface RowPlan {
  rowId: string
  units: (ReviewUnit & { where: string })[]
  /** Issues for the parts that were not sent because they are over `UNIT_MAX_CHARS`. */
  tooLong: string[]
}

interface Piece {
  where: string
  /** Set when it differs from the row's usual unit kind. */
  kind?: ReviewUnitKind
  content: string
}

const bare = (id: string) => id.replace(/^(word|char):/, '')
const joined = (words: ReadingContentWord[]) => words.map((w) => w.text).join('')
/** `words` lists only the words given their own meaning, to keep units small. */
const sentence = (s: ReadingContentSentence) => {
  const words = s.words.filter((w) => w.meaning?.vi).map((w) => ({ zh: w.text, vi: w.meaning!.vi }))
  return { zh: joined(s.words), pinyin: s.words.map((w) => w.pinyin ?? '').join(' ').trim(), vi: s.translation.vi, ...(words.length > 0 && { words }) }
}
const lessonSentence = (s: LessonSentence) => ({ ...sentence(s), ...(s.blank !== undefined && { blank: s.words[s.blank]?.text }) })
const vocab = (w: ReadingContentWord) => ({ zh: w.text, pinyin: w.pinyin ?? '', vi: w.meaning?.vi ?? '' })
const readingHead = (r: ReadingContent) => ({ title: sentence(r.title), questions: r.questions.map(sentence), vocabulary: r.vocabulary.map(vocab) })
const readingParagraphs = (r: ReadingContent) => r.paragraphs.map((p) => ({ ...(p.speaker && { speaker: sentence(p.speaker) }), sentences: p.sentences.map(sentence) }))

/** Read leniently, as the old per-note review did: a half-written note is still worth a look. */
function grammarPieces(row: ContentRow): Piece[] {
  const d = (isRecord(row.draft) ? row.draft : {}) as Record<string, unknown>
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  const vi = (v: unknown) => str(isRecord(v) ? v.vi : undefined)
  const title = vi(d.title)
  const content = JSON.stringify({
    word: str(d.word),
    pinyin: str(d.pinyin),
    title,
    pattern: str(d.pattern),
    explanation: vi(d.explanation),
    examples: (Array.isArray(d.examples) ? d.examples : []).map((e) => ({ zh: str(isRecord(e) ? e.zh : undefined), translation: vi(isRecord(e) ? e.translation : undefined) })),
  })
  return [{ where: title.trim() || contentTitle(row.kind, row.draft), content }]
}

function topicSetPieces(row: ContentRow): Piece[] {
  const t = parseTopicSetContent(row.draft)
  if (!t) return []
  const where = t.name.vi.trim() || contentTitle(row.kind, row.draft)
  const head = { name: t.name.vi, description: t.description.vi }
  const pieces: Piece[] = []
  let run: { zh: string; meaning: string }[] = []
  const flush = () => run.length > 0 && pieces.push({ where, content: JSON.stringify({ ...head, words: run }) })
  for (const id of t.itemIds) {
    const word = { zh: bare(id), meaning: t.meanings[id]?.vi ?? '' }
    if (run.length > 0 && JSON.stringify({ ...head, words: [...run, word] }).length > UNIT_MAX_CHARS) {
      flush()
      run = []
    }
    run.push(word)
  }
  flush()
  if (pieces.length === 0) pieces.push({ where, content: JSON.stringify({ ...head, words: [] }) })
  return pieces
}

/** Runs of whole paragraphs, each under the cap unless a single paragraph is over it. */
function paragraphRuns<T>(paragraphs: T[], wrap: (run: T[]) => unknown, label = 'Đoạn'): Piece[] {
  const pieces: Piece[] = []
  let from = 0
  const flush = (to: number) =>
    to > from && pieces.push({ where: to - from === 1 ? `${label} ${to}` : `${label} ${from + 1}-${to}`, content: JSON.stringify(wrap(paragraphs.slice(from, to))) })
  paragraphs.forEach((_, i) => {
    if (i > from && JSON.stringify(wrap(paragraphs.slice(from, i + 1))).length > UNIT_MAX_CHARS) {
      flush(i)
      from = i
    }
  })
  flush(paragraphs.length)
  return pieces
}

function readingPieces(row: ContentRow): Piece[] {
  const r = parseReadingContent(row.draft)
  if (!r) return []
  const pieces: Piece[] = [
    {
      where: contentTitle(row.kind, row.draft),
      content: JSON.stringify(readingHead(r)),
    },
  ]
  return [...pieces, ...paragraphRuns(readingParagraphs(r), (paragraphs) => ({ paragraphs }))]
}

// The answer as text: AI miscounts an index
const question = (q: LessonQuestion) => ({ prompt: q.prompt.vi, options: q.options.map((o) => o.vi), answer: q.options[q.answer]!.vi })
const lectureBlock = (b: LectureBlock) =>
  b.type === 'say'
    ? { type: b.type, text: b.text.vi, examples: b.examples.map((e) => ({ zh: e.zh, pinyin: e.pinyin, vi: e.meaning?.vi ?? '', ...(e.note && { note: e.note.vi }) })) }
    : { type: b.type, ...question(b.question), ...(b.listen && { listen: b.listen }), ...(b.explain && { explain: b.explain.vi }) }

/** One piece; over the cap, the lecture goes apart, split between blocks; then the dialogue goes apart with the questions about it, and a dialogue still over it is split by paragraphs. */
function lessonPieces(l: LessonContent, where: string): Piece[] {
  const rest = {
    title: l.title.vi,
    words: l.words.map((id) => ({ zh: bare(id), meaning: l.meanings?.[id]?.vi ?? '' })),
    // A Korean lesson's own vocabulary (its "words" are empty)
    ...(l.vocab && l.vocab.length > 0 && { vocab: l.vocab.map((w) => ({ word: w.text, meaning: w.meaning.vi })) }),
    sentences: l.sentences.map(lessonSentence),
  }
  const questions = l.questions.map(question)
  const dialogue = l.dialogue && { ...readingHead(l.dialogue), paragraphs: readingParagraphs(l.dialogue) }
  const lecture = l.lecture?.map(lectureBlock)
  const whole = JSON.stringify({ ...rest, questions, dialogue, lecture })
  if (whole.length <= UNIT_MAX_CHARS) return [{ where, content: whole }]
  if (lecture) {
    const others = l.words.length > 0 || (l.vocab?.length ?? 0) > 0 || l.sentences.length > 0 || l.questions.length > 0 || l.dialogue !== null
    return [
      ...(others ? lessonPieces({ ...l, lecture: undefined }, where) : []),
      ...paragraphRuns(lecture, (run) => ({ title: l.title.vi, lecture: run }), 'Khối').map((p) => ({ ...p, where: `${text.aiReview.lectureOf(where)} · ${p.where}` })),
    ]
  }
  if (!dialogue) return [{ where, content: whole }]
  const own = { where, content: JSON.stringify(rest) }
  const title = l.title.vi
  const apart = { where: text.aiReview.dialogueOf(where), content: JSON.stringify({ title, questions, dialogue }) }
  if (apart.content.length <= UNIT_MAX_CHARS) return [own, apart]
  const { paragraphs, ...head } = dialogue
  return [
    own,
    // The questions are checked against the whole dialogue, here as plain text
    { where: apart.where, content: JSON.stringify({ title, questions, dialogue: { ...head, text: paragraphs.map((p) => `${p.speaker ? `${p.speaker.zh}: ` : ''}${p.sentences.map((s) => s.zh).join('')}`) } }) },
    ...paragraphRuns(paragraphs, (run) => ({ title, dialogue: { paragraphs: run } })).map((p) => ({ ...p, where: `${apart.where} · ${p.where}` })),
  ]
}

function coursePieces(row: ContentRow): Piece[] {
  const c = parseCourseContent(row.draft)
  // The review prompt is written for Chinese
  if (!c) return []
  const chapters = c.chapters.map((ch) => ({ title: ch.title.vi, lessons: ch.lessons.map((l) => l.title.vi) }))
  return [
    { where: text.aiReview.courseInfo, kind: 'course', content: JSON.stringify({ title: c.title.vi, description: c.description.vi, chapters }) },
    ...c.chapters.flatMap((ch) => ch.lessons).flatMap((l, i) => lessonPieces(l, l.title.vi.trim() || `Bài ${i + 1}`)),
  ]
}

const PIECES = { grammar: grammarPieces, topic_set: topicSetPieces, reading: readingPieces, course: coursePieces } as const
const UNIT_KIND = { grammar: 'grammar', topic_set: 'topic_set', reading: 'reading', course: 'lesson' } as const

/** Splits a row into the parts AI reads. An unreadable draft gives no units and nothing too long, so it never counts as reviewed. */
export function planRow(row: ContentRow): RowPlan {
  const make = PIECES[row.kind as keyof typeof PIECES]
  const pieces = make ? make(row) : []
  const sendable = pieces.filter((p) => p.content.length <= UNIT_MAX_CHARS)
  // A Korean course's units say so: they are reviewed with the Korean prompt
  const korean = row.kind === 'course' && isRecord(row.draft) && row.draft.language === 'ko'
  return {
    rowId: row.id,
    tooLong: pieces.filter((p) => p.content.length > UNIT_MAX_CHARS).map((p) => text.aiReview.tooLong(p.where)),
    units: sendable.map((p, i) => ({
      id: `${row.id}#${i}`,
      kind: p.kind ?? UNIT_KIND[row.kind as keyof typeof UNIT_KIND],
      content: p.content,
      where: pieces.length === 1 ? '' : p.where,
      ...(korean && { language: 'ko' as const }),
    })),
  }
}

/** As long as it is in JSON, where a quote takes two characters. */
const jsonSize = (value: unknown) => JSON.stringify(value).length

/** Every lesson in short, within one call: its title, its new words and how each part of its lecture begins. */
function flowContent(course: CourseContent): string {
  const lessons = course.chapters.flatMap((ch) => ch.lessons)
  const room = Math.floor((CALL_MAX_CHARS - 300) / Math.max(1, lessons.length)) - 1
  const short = lessons.map((l, i) => {
    const all = l.vocab?.map((w) => w.text) ?? l.words.map(bare)
    const said = (l.lecture ?? []).flatMap((b) => (b.type === 'say' ? [b.text.vi] : []))
    // The number stays when the words themselves are cut
    const entry = { no: i + 1, title: l.title.vi, wordCount: all.length, words: all.join(', ').slice(0, Math.floor(room / 3)), lecture: '' }
    // An equal share for each part, so the end of a long lecture is there too
    for (let each = said.length > 0 ? Math.floor((room - jsonSize(entry)) / said.length) : 0; each > 3; each -= 3) {
      const lecture = said.map((text) => text.slice(0, each)).join(' / ')
      if (jsonSize({ ...entry, lecture }) <= room) return { ...entry, lecture }
    }
    return entry
  })
  return JSON.stringify({ title: course.title.vi, level: course.level, lessons: short }).slice(0, CALL_MAX_CHARS)
}

export interface CourseCheckPlan {
  units: (ReviewUnit & { where: string; lessonId: string })[]
  /** Parts over the limit, which AI cannot read. */
  tooLong: { lessonId: string; where: string }[]
}

/** The parts of a course AI reads to find what is wrong in it: each lesson, then all of them together. */
export function planCourseCheck(rowId: string, course: CourseContent): CourseCheckPlan {
  const korean = courseLanguage(course) === 'ko' && { language: 'ko' as const }
  const lessons = course.chapters.flatMap((ch) => ch.lessons)
  // `where` within the lesson: the lesson itself is shown above its remarks
  const pieces = lessons.flatMap((l) => lessonPieces(l, '').map((p) => ({ ...p, where: p.where.replace(/^ · /, ''), lessonId: l.id })))
  const fits = pieces.filter((p) => p.content.length <= UNIT_MAX_CHARS)
  const unit = (content: string, i: number, kind: ReviewUnitKind, where: string, lessonId: string) => ({ id: `${rowId}#${i}`, kind, content, where, lessonId, ...korean })
  return {
    units: [
      ...fits.map((p, i) => unit(p.content, i, 'lesson', p.where, p.lessonId)),
      ...(lessons.length > 1 ? [unit(flowContent(course), fits.length, 'course_flow', '', lessons[0]!.id)] : []),
    ],
    tooLong: pieces.filter((p) => p.content.length > UNIT_MAX_CHARS).map(({ lessonId, where }) => ({ lessonId, where })),
  }
}

/** Which lesson a remark is about: one on the whole course begins with "Bài N:". */
export function lessonOfIssue(issue: string, unit: { kind: ReviewUnitKind; lessonId: string }, course: CourseContent): string {
  const no = unit.kind === 'course_flow' ? /^Bài (\d+)/u.exec(issue)?.[1] : undefined
  return course.chapters.flatMap((ch) => ch.lessons)[Number(no) - 1]?.id ?? unit.lessonId
}

/** What AI looks at in this part, in words for the admin. */
export function checksOf(unit: ReviewUnit): string[] {
  const c = text.aiReview.check
  const data = JSON.parse(unit.content) as Record<string, unknown>
  const has = (v: unknown) => Array.isArray(v) && v.length > 0
  switch (unit.kind) {
    case 'lesson':
      return [has(data.lecture) && c.lecture, has(data.words) && c.words, has(data.sentences) && c.sentences, data.dialogue && c.dialogue, has(data.questions) && c.questions].filter((x) => typeof x === 'string')
    case 'reading':
      return has(data.paragraphs) ? [c.paragraphs] : [c.title, has(data.questions) && c.questionText, has(data.vocabulary) && c.words].filter((x) => typeof x === 'string')
    case 'grammar':
      return [c.explanation, c.pattern, c.sentences]
    case 'topic_set':
      return [c.nameAndDescription, c.words]
    case 'course':
      return [c.nameAndDescription, c.chapters]
    case 'course_flow':
      return [c.chapters]
  }
}

/** Packs units in order; a new call starts when the next unit would pass the unit or character cap. */
export function packCalls(plans: readonly { units: readonly ReviewUnit[] }[]): ReviewUnit[][] {
  const calls: ReviewUnit[][] = []
  let chars = 0
  for (const { id, kind, content, language } of plans.flatMap((p) => p.units)) {
    const last = calls.at(-1)
    // A call is one language: the function picks its prompt by it
    if (!last || last.length >= CALL_MAX_UNITS || chars + content.length > CALL_MAX_CHARS || (last[0]?.language ?? 'zh') !== (language ?? 'zh')) {
      calls.push([])
      chars = 0
    }
    calls.at(-1)!.push({ id, kind, content, ...(language && { language }) })
    chars += content.length
  }
  return calls
}

/** One verdict for a row; `null` while it can't be judged (a part has no result and nothing flags it yet). */
export function verdict(plan: RowPlan, results: Map<string, ReviewResult>): { ok: boolean; issues: string[] } | null {
  if (plan.units.length === 0 && plan.tooLong.length === 0) return null
  const missing = plan.units.some((u) => !results.has(u.id))
  const flagged = plan.tooLong.length > 0 || plan.units.some((u) => results.get(u.id)?.ok === false)
  if (missing && !flagged) return null
  const issues = [
    ...plan.tooLong,
    ...plan.units.flatMap((u) => (results.get(u.id)?.issues ?? []).map((i) => (u.where ? `${u.where} · ${i}` : i))),
  ]
  return { ok: !flagged && !missing, issues: flagged ? issues : [] }
}

/** What the queue shows for a row: a part AI cannot read whole is flagged at once, whatever was stored before. */
export function rowLabel(row: ContentRow, reviews: Record<string, StoredReview>, plan = planRow(row)): ReviewLabel {
  return plan.tooLong.length > 0 ? { state: 'flagged', issues: verdict(plan, new Map())!.issues } : labelFor(row, reviews)
}

export const sendBackNote = (issues: string[]): string => [text.aiReview.notePrefix, ...issues.map((i) => `- ${i}`)].join('\n')

/** Reviews `rows` call by call; a row is stored only once all its parts were asked about. Stops on abort or at the first error, keeping earlier rows. */
export async function runContentReview(
  rows: ContentRow[],
  call: (units: ReviewUnit[]) => Promise<ReviewResult[]>,
  opts: { onBatch: (reviews: Record<string, StoredReview>, done: number) => void; signal?: AbortSignal },
): Promise<{ error?: unknown }> {
  const plans = rows.map(planRow)
  const updatedAt = new Map(rows.map((r) => [r.id, r.updatedAt]))
  const results = new Map<string, ReviewResult>()
  const asked = new Set<string>()
  const emitted = new Set<string>()
  const collect = (): Record<string, StoredReview> => {
    const reviews: Record<string, StoredReview> = {}
    for (const plan of plans) {
      if (emitted.has(plan.rowId) || plan.units.some((u) => !asked.has(u.id))) continue
      const v = verdict(plan, results)
      if (!v) continue
      emitted.add(plan.rowId)
      reviews[plan.rowId] = { updatedAt: updatedAt.get(plan.rowId)!, ...v }
    }
    return reviews
  }
  const early = collect()
  if (Object.keys(early).length > 0) opts.onBatch(early, 0)
  const calls = packCalls(plans)
  for (const [i, units] of calls.entries()) {
    if (opts.signal?.aborted) return {}
    try {
      const reply = await call(units)
      for (const u of units) asked.add(u.id)
      for (const r of reply) if (asked.has(r.id)) results.set(r.id, r)
    } catch (error) {
      return { error }
    }
    opts.onBatch(collect(), i + 1)
  }
  return {}
}
