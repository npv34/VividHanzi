/** Plain TypeScript (no Deno APIs) so that vitest can test it. AI reads grammar notes and flags what a person should check. */
import { extractJson, type ChatRequest } from './provider.ts'
import { IMPORT_MAX_TOKENS } from './courseImport.ts'
import { contentOf, text, withJsonMode } from './reviewFixes.ts'

/** One call is one AI charge; ten notes keep the reply well inside max_tokens. */
export const GRAMMAR_REVIEW_MAX_NOTES = 10
export const REVIEW_LIMITS = { id: 100, word: 100, pinyin: 200, title: 200, pattern: 300, explanation: 4000, zh: 300, translation: 500, examples: 8 }
const MAX_ISSUES = 3
const MAX_ISSUE_LENGTH = 300

export interface ReviewNote {
  id: string
  word: string
  pinyin: string
  title: string
  pattern: string
  explanation: string
  examples: { zh: string; translation: string }[]
}
export interface ReviewResult {
  id: string
  ok: boolean
  issues: string[]
}

const bad = { ok: false, status: 400, error: 'bad_request' } as const
const fits = (v: unknown, max: number) => typeof v === 'string' && v.length <= max

function parseNote(raw: unknown): ReviewNote | null {
  const n = (raw ?? {}) as Record<string, unknown>
  if (typeof n.id !== 'string' || n.id === '' || n.id.length > REVIEW_LIMITS.id) return null
  for (const field of ['word', 'pinyin', 'title', 'pattern', 'explanation'] as const) {
    if (!fits(n[field], REVIEW_LIMITS[field])) return null
  }
  if (!Array.isArray(n.examples) || n.examples.length > REVIEW_LIMITS.examples) return null
  const examples: ReviewNote['examples'] = []
  for (const ex of n.examples) {
    const { zh, translation } = (ex ?? {}) as { zh?: unknown; translation?: unknown }
    if (!fits(zh, REVIEW_LIMITS.zh) || !fits(translation, REVIEW_LIMITS.translation)) return null
    examples.push({ zh: zh as string, translation: translation as string })
  }
  return { id: n.id, word: n.word as string, pinyin: n.pinyin as string, title: n.title as string, pattern: n.pattern as string, explanation: n.explanation as string, examples }
}

export function parseGrammarReviewRequest(body: unknown): { ok: true; kind: 'grammar_review'; notes: ReviewNote[] } | { ok: false; status: 400; error: 'bad_request' } {
  const notes = (body as { notes?: unknown } | null)?.notes
  if (!Array.isArray(notes) || notes.length < 1 || notes.length > GRAMMAR_REVIEW_MAX_NOTES) return bad
  const out: ReviewNote[] = []
  for (const raw of notes) {
    const note = parseNote(raw)
    if (!note || out.some((n) => n.id === note.id)) return bad
    out.push(note)
  }
  return { ok: true, kind: 'grammar_review', notes: out }
}

const REVIEW_PROMPT = `Bạn là người soát giáo trình tiếng Trung cho người Việt mới học. Bạn nhận một danh sách ghi chú ngữ pháp, mỗi ghi chú có "id", "word" (từ hoặc cấu trúc chính), "pinyin", "title", "pattern" (mẫu câu), "explanation" (giải thích tiếng Việt) và "examples" (câu ví dụ "zh" kèm bản dịch "translation").
Với mỗi ghi chú, kiểm tra:
1. Giải thích và mẫu câu có đúng với điểm ngữ pháp không.
2. Mỗi câu ví dụ có tự nhiên, đúng ngữ pháp và có dùng đúng điểm ngữ pháp này không.
3. Bản dịch tiếng Việt có khớp nghĩa câu không.
4. Pinyin của từ và của mẫu câu có đúng không.
5. Có điều gì dễ gây hiểu nhầm cho người mới học không.
Lỗi chính tả nhỏ hoặc cách diễn đạt khác mà vẫn đúng thì không tính là vấn đề.
Ghi chú không có vấn đề: "ok": true và "issues": []. Có vấn đề: "ok": false và "issues" gồm tối đa 3 câu ngắn bằng tiếng Việt, nói rõ chỗ sai.
Chỉ trả về JSON đúng dạng {"results":[{"id":"…","ok":true,"issues":[]}]}, mỗi ghi chú một mục, không thêm chữ nào khác.`

export function buildGrammarReviewRequest(notes: ReviewNote[], model: string, opts: { jsonMode?: boolean } = {}): ChatRequest {
  return withJsonMode(
    {
      model,
      messages: [
        { role: 'system' as const, content: REVIEW_PROMPT },
        { role: 'user' as const, content: JSON.stringify({ notes }) },
      ],
      max_tokens: IMPORT_MAX_TOKENS,
    },
    opts,
  )
}

/** Notes the reply leaves out are not in the result: the caller treats them as not reviewed, never as fine. */
export function parseGrammarReviewReply(body: unknown, askedIds: Set<string>): ReviewResult[] | null {
  const content = contentOf(body)
  if (typeof content !== 'string') return null
  const parsed = extractJson(content) as { results?: unknown } | null
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.results)) return null
  const out: ReviewResult[] = []
  for (const raw of parsed.results) {
    const { id, ok, issues } = (raw ?? {}) as { id?: unknown; ok?: unknown; issues?: unknown }
    if (typeof id !== 'string' || !askedIds.has(id) || typeof ok !== 'boolean' || out.some((r) => r.id === id)) continue
    const list = ok || !Array.isArray(issues) ? [] : issues.map(text).filter((s) => s !== '').slice(0, MAX_ISSUES).map((s) => s.slice(0, MAX_ISSUE_LENGTH))
    out.push({ id, ok, issues: list })
  }
  return out.length > 0 ? out : null
}
