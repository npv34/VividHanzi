import type { LessonContent } from '../../../src/features/content/course.ts'
import { parseCourseContent } from '../../../src/features/content/course.ts'
import { isRecord } from '../../../src/lib/guards.ts'
import { parseReadingContent, type ReadingContentSentence, type ReadingContentWord } from '../../../src/features/content/reading.ts'
import { parseTopicSetContent } from '../../../src/features/content/topicSet.ts'
import { CALL_MAX_CHARS, CALL_MAX_UNITS, UNIT_MAX_CHARS, type ReviewResult, type ReviewUnit } from '../../../supabase/functions/ai-fill/contentReview.ts'
import { contentTitle, type ContentRow } from '../content/contentApi.ts'
import { text } from '../text.ts'
import { labelFor, type ReviewLabel, type StoredReview } from './grammarReview.ts'

export const ROW_MAX_ISSUES = 10

export interface RowPlan {
  rowId: string
  units: (ReviewUnit & { where: string })[]
  /** Issues for the parts that were not sent because they are over `UNIT_MAX_CHARS`. */
  tooLong: string[]
}

interface Piece {
  where: string
  content: string
}

const bare = (id: string) => id.replace(/^(word|char):/, '')
const joined = (words: ReadingContentWord[]) => words.map((w) => w.text).join('')
const sentence = (s: ReadingContentSentence) => ({ zh: joined(s.words), pinyin: s.words.map((w) => w.pinyin ?? '').join(' ').trim(), vi: s.translation.vi })
const vocab = (w: ReadingContentWord) => ({ zh: w.text, pinyin: w.pinyin ?? '', vi: w.meaning?.vi ?? '' })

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

function readingPieces(row: ContentRow): Piece[] {
  const r = parseReadingContent(row.draft)
  if (!r) return []
  const pieces: Piece[] = [
    {
      where: contentTitle(row.kind, row.draft),
      content: JSON.stringify({ title: sentence(r.title), questions: r.questions.map(sentence), vocabulary: r.vocabulary.map(vocab) }),
    },
  ]
  const paragraphs = r.paragraphs.map((p) => ({ ...(p.speaker ? { speaker: sentence(p.speaker) } : {}), sentences: p.sentences.map(sentence) }))
  let from = 0
  const flush = (to: number) =>
    to > from && pieces.push({ where: to - from === 1 ? `Đoạn ${to}` : `Đoạn ${from + 1}-${to}`, content: JSON.stringify({ paragraphs: paragraphs.slice(from, to) }) })
  paragraphs.forEach((_, i) => {
    if (i > from && JSON.stringify({ paragraphs: paragraphs.slice(from, i + 1) }).length > UNIT_MAX_CHARS) {
      flush(i)
      from = i
    }
  })
  flush(paragraphs.length)
  return pieces
}

function lessonContent(l: LessonContent) {
  return JSON.stringify({
    title: l.title.vi,
    words: l.words.map((id) => ({ zh: bare(id), meaning: l.meanings?.[id]?.vi ?? '' })),
    sentences: l.sentences.map((s) => sentence(s)),
    dialogue: l.dialogue && { paragraphs: l.dialogue.paragraphs.map((p) => p.sentences.map(sentence)) },
    questions: l.questions.map((q) => ({ prompt: q.prompt.vi, options: q.options.map((o) => o.vi), answer: q.answer })),
  })
}

function coursePieces(row: ContentRow): Piece[] {
  const c = parseCourseContent(row.draft)
  if (!c) return []
  return c.chapters.flatMap((ch) => ch.lessons).map((l, i) => ({ where: l.title.vi.trim() || `Bài ${i + 1}`, content: lessonContent(l) }))
}

const PIECES = { grammar: grammarPieces, topic_set: topicSetPieces, reading: readingPieces, course: coursePieces } as const
const UNIT_KIND = { grammar: 'grammar', topic_set: 'topic_set', reading: 'reading', course: 'lesson' } as const

/** Splits a row into the parts AI reads. An unreadable draft gives no units and nothing too long, so it never counts as reviewed. */
export function planRow(row: ContentRow): RowPlan {
  const make = PIECES[row.kind as keyof typeof PIECES]
  const pieces = make ? make(row) : []
  const sendable = pieces.filter((p) => p.content.length <= UNIT_MAX_CHARS)
  return {
    rowId: row.id,
    tooLong: pieces.filter((p) => p.content.length > UNIT_MAX_CHARS).map((p) => text.aiReview.tooLong(p.where)),
    units: sendable.map((p, i) => ({
      id: `${row.id}#${i}`,
      kind: UNIT_KIND[row.kind as keyof typeof UNIT_KIND],
      content: p.content,
      where: pieces.length === 1 ? '' : p.where,
    })),
  }
}

/** Packs units in order; a new call starts when the next unit would pass the unit or character cap. */
export function packCalls(plans: RowPlan[]): ReviewUnit[][] {
  const calls: ReviewUnit[][] = []
  let chars = 0
  for (const { id, kind, content } of plans.flatMap((p) => p.units)) {
    const last = calls.at(-1)
    if (!last || last.length >= CALL_MAX_UNITS || chars + content.length > CALL_MAX_CHARS) {
      calls.push([])
      chars = 0
    }
    calls.at(-1)!.push({ id, kind, content })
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
  ].slice(0, ROW_MAX_ISSUES)
  return { ok: !flagged && !missing, issues: flagged ? issues : [] }
}

/** What the queue shows for a row: a part AI cannot read whole is flagged at once, whatever was stored before. */
export function rowLabel(row: ContentRow, reviews: Record<string, StoredReview>, plan = planRow(row)): ReviewLabel {
  return plan.tooLong.length > 0 ? { state: 'flagged', issues: verdict(plan, new Map())!.issues } : labelFor(row, reviews)
}

export const sendBackNote = (issues: string[]): string => [text.aiReview.notePrefix, ...issues.map((i) => `- ${i}`)].join('\n')

/** Reviews `rows` call by call; a row is stored only once all its parts have results. Stops on abort or at the first error, keeping earlier rows. */
export async function runContentReview(
  rows: ContentRow[],
  call: (units: ReviewUnit[]) => Promise<ReviewResult[]>,
  opts: { onBatch: (reviews: Record<string, StoredReview>, done: number) => void; signal?: AbortSignal },
): Promise<{ error?: unknown }> {
  const plans = rows.map(planRow)
  const updatedAt = new Map(rows.map((r) => [r.id, r.updatedAt]))
  const results = new Map<string, ReviewResult>()
  const emitted = new Set<string>()
  const collect = (): Record<string, StoredReview> => {
    const reviews: Record<string, StoredReview> = {}
    for (const plan of plans) {
      if (emitted.has(plan.rowId) || plan.units.some((u) => !results.has(u.id))) continue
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
      const asked = new Set(units.map((u) => u.id))
      for (const r of await call(units)) if (asked.has(r.id)) results.set(r.id, r)
    } catch (error) {
      return { error }
    }
    opts.onBatch(collect(), i + 1)
  }
  return {}
}
