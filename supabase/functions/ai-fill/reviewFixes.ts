/** Plain TypeScript (no Deno APIs) so that vitest can test it. */
import { extractJson, type ChatRequest } from './provider.ts'
import { IMPORT_MAX_TOKENS } from './courseImport.ts'
import { LIMITS, parseLanguage, type ContentLanguage } from './request.ts'

const bad = { ok: false, status: 400, error: 'bad_request' } as const
const HAN = /\p{Script=Han}/gu
const SYLLABLE = /^[\p{Script=Latin}\p{M}]+$/u
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const contentOf = (body: unknown) => (body as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content
export const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
export const withJsonMode = (request: ChatRequest, opts: { jsonMode?: boolean }): ChatRequest =>
  opts.jsonMode === false ? request : { ...request, response_format: { type: 'json_object' as const } }

/** Same as the provider batch: more items can overflow max_tokens and a truncated reply stays charged. */
export const PINYIN_MAX_ITEMS = 50

export type PinyinItem = { id: string; zh: string; context: string }

export function parsePinyinRequest(body: unknown): { ok: true; kind: 'pinyin'; items: PinyinItem[] } | { ok: false; status: 400; error: 'bad_request' } {
  const { items } = (body ?? {}) as { items?: unknown }
  if (!Array.isArray(items) || items.length < 1 || items.length > PINYIN_MAX_ITEMS) return bad
  let total = 0
  const out: PinyinItem[] = []
  const ids = new Set<string>()
  for (const raw of items) {
    const { id, zh, context } = (raw ?? {}) as { id?: unknown; zh?: unknown; context?: unknown }
    if (typeof id !== 'string' || id === '' || id.length > LIMITS.zh || ids.has(id) || typeof zh !== 'string' || zh.trim() === '' || zh.length > LIMITS.zh) return bad
    if (typeof context !== 'string' || context.length > LIMITS.context) return bad
    ids.add(id)
    total += id.length + zh.length + context.length
    out.push({ id, zh, context })
  }
  return total > LIMITS.total ? bad : { ok: true, kind: 'pinyin', items: out }
}

const PINYIN_PROMPT = `Bạn là trợ lý giúp giáo viên ghi pinyin cho từ tiếng Trung.
Mỗi mục có "id", "zh" (từ cần ghi pinyin) và "context" (cả câu chứa từ đó, có thể rỗng). Hãy chọn cách đọc đúng với ngữ cảnh.
Pinyin viết chữ thường, có dấu thanh, các âm tiết cách nhau bằng dấu cách, số âm tiết bằng số chữ Hán của "zh" (riêng 儿 đọc là "r" thì tính là một âm tiết).
Chỉ trả về JSON đúng dạng {"items":[{"id":"…","pinyin":"…"}]}, mỗi id được cho đúng một mục, không thêm chữ nào khác.`

export function buildPinyinRequest(items: PinyinItem[], model: string, opts: { jsonMode?: boolean } = {}): ChatRequest {
  return withJsonMode({
    model,
    messages: [
      { role: 'system' as const, content: PINYIN_PROMPT },
      { role: 'user' as const, content: JSON.stringify({ items }) },
    ],
    max_tokens: 4000,
  }, opts)
}

/** Keeps the items whose syllable count matches the word; anything else is dropped. */
export function parsePinyinReply(body: unknown, asked: Map<string, string>): { id: string; pinyin: string }[] | null {
  const content = contentOf(body)
  if (typeof content !== 'string') return null
  const parsed = extractJson(content) as { items?: unknown } | null
  if (!parsed || !Array.isArray(parsed.items)) return null
  const seen = new Set<string>()
  const out: { id: string; pinyin: string }[] = []
  for (const raw of parsed.items) {
    const { id, pinyin } = (raw ?? {}) as { id?: unknown; pinyin?: unknown }
    if (typeof id !== 'string' || !asked.has(id) || seen.has(id) || typeof pinyin !== 'string') continue
    const syllables = pinyin.trim().split(/\s+/)
    const hanCount = asked.get(id)!.match(HAN)?.length ?? 0
    if (hanCount === 0 || syllables.length !== hanCount || !syllables.every((s) => SYLLABLE.test(s))) continue
    seen.add(id)
    out.push({ id, pinyin: syllables.join(' ') })
  }
  return out.length > 0 ? out : null
}

export type Example = { zh: string; vi: string }
export type GrammarNoteRequest = { point: string; level: number | null; examples: Example[] }
export type GrammarNoteReply = { slug: string; word: string; pinyin: string; title: string; pattern: string; explanation: string; examples: Example[] }

export function parseGrammarNoteRequest(body: unknown): ({ ok: true; kind: 'grammar_note' } & GrammarNoteRequest) | { ok: false; status: 400; error: 'bad_request' } {
  const { point, level, examples } = (body ?? {}) as { point?: unknown; level?: unknown; examples?: unknown }
  if (typeof point !== 'string' || point.trim() === '' || point.length > 200) return bad
  if (level !== null && (!Number.isInteger(level) || (level as number) < 1 || (level as number) > 9)) return bad
  if (!Array.isArray(examples) || examples.length > 6) return bad
  const out: Example[] = []
  for (const raw of examples) {
    const { zh, vi } = (raw ?? {}) as { zh?: unknown; vi?: unknown }
    if (typeof zh !== 'string' || zh.length > LIMITS.zh || typeof vi !== 'string' || vi.length > LIMITS.context) return bad
    out.push({ zh, vi })
  }
  return { ok: true, kind: 'grammar_note', point, level: level as number | null, examples: out }
}

const GRAMMAR_PROMPT = `Bạn là trợ lý giúp giáo viên viết ghi chú ngữ pháp tiếng Trung cho người Việt.
Bạn nhận một điểm ngữ pháp ("point"), cấp HSK ("level", có thể null) và vài câu ví dụ lấy từ bài học (có thể rỗng). Hãy viết bản nháp ghi chú, dùng chữ giản thể.
"slug": chữ thường không dấu, chỉ gồm a-z, 0-9 và dấu gạch ngang, tối đa 60 ký tự (ví dụ "ba-sentence").
"word": từ hoặc cấu trúc chính bằng chữ Hán. "pinyin": pinyin của "word", viết chữ thường, không dấu thanh.
"title": tên điểm ngữ pháp bằng tiếng Việt. "pattern": mẫu câu (ví dụ "S + 把 + O + V"). "explanation": giải thích tiếng Việt ngắn gọn, dễ hiểu.
"examples": 1 đến 4 ví dụ, mỗi ví dụ có "zh" và "vi" (bản dịch tiếng Việt tự nhiên); có thể dùng lại ví dụ được cho nếu đúng.
Chỉ trả về JSON đúng dạng {"slug":"…","word":"…","pinyin":"…","title":"…","pattern":"…","explanation":"…","examples":[{"zh":"…","vi":"…"}]}, không thêm chữ nào khác.`

export function buildGrammarNoteRequest(req: GrammarNoteRequest, model: string, opts: { jsonMode?: boolean } = {}): ChatRequest {
  return withJsonMode({
    model,
    messages: [
      { role: 'system' as const, content: GRAMMAR_PROMPT },
      { role: 'user' as const, content: JSON.stringify({ point: req.point, level: req.level, examples: req.examples }) },
    ],
    max_tokens: IMPORT_MAX_TOKENS,
  }, opts)
}

/** All or nothing: one broken field makes the whole note unusable. */
export function parseGrammarNoteReply(body: unknown): GrammarNoteReply | null {
  const content = contentOf(body)
  if (typeof content !== 'string') return null
  const p = extractJson(content) as Record<string, unknown> | null
  if (!p || typeof p !== 'object') return null
  const { slug, word, pinyin, title, pattern, explanation } = p
  if (typeof slug !== 'string' || slug.length > 60 || !SLUG.test(slug)) return null
  const fields = [word, pinyin, title, pattern, explanation].map(text)
  if (fields.some((f) => f === '')) return null
  if (!Array.isArray(p.examples) || p.examples.length < 1 || p.examples.length > 4) return null
  const examples: Example[] = []
  for (const raw of p.examples) {
    const { zh, vi } = (raw ?? {}) as { zh?: unknown; vi?: unknown }
    if (text(zh) === '' || text(vi) === '') return null
    examples.push({ zh: text(zh), vi: text(vi) })
  }
  const [w = '', py = '', t = '', pat = '', ex = ''] = fields
  return { slug, word: w, pinyin: py, title: t, pattern: pat, explanation: ex, examples }
}

export type QuestionTurn = { speaker: string; zh: string; vi: string }
export type QuestionsRequest = { dialogue: QuestionTurn[]; existing: string[]; count: number; language?: ContentLanguage }
export type DraftQuestion = { prompt: string; options: string[]; answer: number }

export function parseQuestionsRequest(body: unknown): ({ ok: true; kind: 'questions' } & QuestionsRequest) | { ok: false; status: 400; error: 'bad_request' } {
  const { dialogue, existing, count } = (body ?? {}) as { dialogue?: unknown; existing?: unknown; count?: unknown }
  const language = parseLanguage((body as { language?: unknown } | null)?.language)
  if (!language) return bad
  if (!Array.isArray(dialogue) || dialogue.length < 1 || dialogue.length > 60) return bad
  if (!Array.isArray(existing) || existing.length > 10) return bad
  if (!Number.isInteger(count) || (count as number) < 1 || (count as number) > 6) return bad
  let total = 0
  const turns: QuestionTurn[] = []
  for (const raw of dialogue) {
    const { speaker, zh, vi } = (raw ?? {}) as { speaker?: unknown; zh?: unknown; vi?: unknown }
    if (typeof speaker !== 'string' || speaker.length > 20 || typeof zh !== 'string' || zh.length > 300 || typeof vi !== 'string' || vi.length > 300) return bad
    total += speaker.length + zh.length + vi.length
    turns.push({ speaker, zh, vi })
  }
  for (const e of existing) {
    if (typeof e !== 'string' || e.length > 300) return bad
    total += e.length
  }
  return total > 20000 ? bad : { ok: true, kind: 'questions', dialogue: turns, existing: existing as string[], count: count as number, ...language }
}

const QUESTIONS_PROMPT = `Bạn là trợ lý giúp giáo viên viết câu hỏi đọc hiểu cho một bài hội thoại tiếng Trung.
Bạn nhận "dialogue" (các lượt lời: "speaker", "zh" là câu tiếng Trung, "vi" là bản dịch), "existing" (các câu hỏi đã có) và "count" (số câu hỏi cần viết).
Hãy viết đúng "count" câu hỏi trắc nghiệm bằng tiếng Việt về nội dung hội thoại (ai, làm gì, ở đâu, khi nào…), khác với các câu trong "existing", và chỉ dựa vào hội thoại là trả lời được.
Mỗi câu có 3 hoặc 4 lựa chọn bằng tiếng Việt, ngắn gọn, khác nhau, chỉ đúng một lựa chọn đúng.
Giới hạn: câu hỏi tối đa 300 ký tự, mỗi lựa chọn tối đa 200 ký tự.
"answer" là chỉ số (bắt đầu từ 0) của lựa chọn đúng trong "options".
Chỉ trả về JSON đúng dạng {"questions":[{"prompt":"…","options":["…","…","…"],"answer":0}]}, không thêm chữ nào khác.`

export function buildQuestionsRequest(req: QuestionsRequest, model: string, opts: { jsonMode?: boolean } = {}): ChatRequest {
  return withJsonMode({
    model,
    messages: [
      // A Korean course's dialogue: the same rules, in Korean terms ("zh" holds the Korean line)
      { role: 'system' as const, content: req.language === 'ko' ? QUESTIONS_PROMPT.replaceAll('tiếng Trung', 'tiếng Hàn') : QUESTIONS_PROMPT },
      { role: 'user' as const, content: JSON.stringify({ dialogue: req.dialogue, existing: req.existing, count: req.count }) },
    ],
    max_tokens: IMPORT_MAX_TOKENS,
  }, opts)
}

/** Keeps the usable questions (at most `count`); one broken question does not spoil the others. */
export function parseQuestionsReply(body: unknown, count: number): DraftQuestion[] | null {
  const content = contentOf(body)
  if (typeof content !== 'string') return null
  const parsed = extractJson(content) as { questions?: unknown } | null
  if (!parsed || !Array.isArray(parsed.questions)) return null
  const out: DraftQuestion[] = []
  for (const raw of parsed.questions) {
    const { prompt, options, answer } = (raw ?? {}) as { prompt?: unknown; options?: unknown; answer?: unknown }
    const p = text(prompt)
    if (p === '' || p.length > 300 || !Array.isArray(options) || options.length < 3 || options.length > 4) continue
    const opts = options.map(text)
    if (opts.some((o) => o === '' || o.length > 200) || new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) continue
    if (!Number.isInteger(answer) || (answer as number) < 0 || (answer as number) >= opts.length) continue
    out.push({ prompt: p, options: opts, answer: answer as number })
    if (out.length === count) break
  }
  return out.length > 0 ? out : null
}
