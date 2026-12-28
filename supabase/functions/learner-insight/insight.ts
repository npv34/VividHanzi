/** Plain TypeScript (no Deno APIs) so that vitest can test it. */
import { extractJson, type ChatRequest } from '../_shared/aiProvider.ts'
import { cutAtSentence } from '../_shared/cutAtSentence.ts'

export const ACTION_CODES = ['quick_review', 'difficult', 'writing_mistakes', 'next_lesson'] as const
export type ActionCode = (typeof ACTION_CODES)[number]
const SKILLS = ['meaning', 'pinyin', 'tones'] as const

export type Studied = 'zh' | 'ko'

export type InsightSummary = {
  language: 'vi' | 'en'
  /** The language being studied; Chinese when an older app does not say. */
  studied: Studied
  daysActive: number
  answers: number
  skills: { skill: (typeof SKILLS)[number]; accuracy: number; answers: number }[]
  weakWords: { hanzi: string; pinyin: string; meaning: string; wrong: number }[]
  writingMistakes: string[]
  course?: { title: string; done: number; total: number; next: string }
  actions: ActionCode[]
}

const isInt = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max
const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max
const isList = (v: unknown, max: number): v is unknown[] => Array.isArray(v) && v.length <= max
const isIn = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T)

/**
 * Request contract: the body is either an InsightSummary (return this week's row, else ask the AI)
 * or `{ "peek": true }` (return this week's row, never ask the AI). Both answer 409 `disabled`
 * when the feature is off; a peek with no row answers 200 `{ "none": true }`.
 */
export const isPeekRequest = (body: unknown): boolean => typeof body === 'object' && body !== null && (body as Record<string, unknown>).peek === true

/** The language a request is about: a note is kept per week and per language. */
export const studiedOf = (body: unknown): Studied => ((body as Record<string, unknown> | null)?.studied === 'ko' ? 'ko' : 'zh')

export const MAX_WEEKLY_ATTEMPTS = 3
/** `count` is this attempt's number from record_insight_attempt, so the 4th call of a week is refused. */
export const isOverWeeklyLimit = (count: number): boolean => count > MAX_WEEKLY_ATTEMPTS

/** Every field is copied out by name, so nothing the app sends beyond the summary reaches the provider. */
export function parseInsightSummary(body: unknown): { ok: true; summary: InsightSummary } | { ok: false } {
  const bad = { ok: false } as const
  if (typeof body !== 'object' || body === null) return bad
  const b = body as Record<string, unknown>
  if (b.language !== 'vi' && b.language !== 'en') return bad
  if (b.studied !== undefined && b.studied !== 'zh' && b.studied !== 'ko') return bad
  if (!isInt(b.daysActive, 0, 7) || !isInt(b.answers, 0, 100000)) return bad
  if (!isList(b.skills, 3) || !isList(b.weakWords, 10) || !isList(b.writingMistakes, 10)) return bad
  if (!isList(b.actions, ACTION_CODES.length) || b.actions.length === 0) return bad

  const skills: InsightSummary['skills'] = []
  for (const raw of b.skills) {
    const { skill, accuracy, answers } = (raw ?? {}) as Record<string, unknown>
    if (!isIn(SKILLS, skill) || typeof accuracy !== 'number' || !(accuracy >= 0 && accuracy <= 1) || !isInt(answers, 0)) return bad
    skills.push({ skill, accuracy, answers })
  }
  const weakWords: InsightSummary['weakWords'] = []
  for (const raw of b.weakWords) {
    const { hanzi, pinyin, meaning, wrong } = (raw ?? {}) as Record<string, unknown>
    if (!isStr(hanzi, 40) || !isStr(pinyin, 40) || !isStr(meaning, 40) || !isInt(wrong, 0)) return bad
    weakWords.push({ hanzi, pinyin, meaning, wrong })
  }
  if (!b.writingMistakes.every((c) => isStr(c, 8))) return bad
  const actions: ActionCode[] = []
  for (const a of b.actions) {
    if (!isIn(ACTION_CODES, a) || actions.includes(a)) return bad
    actions.push(a)
  }
  const summary: InsightSummary = { language: b.language, studied: studiedOf(b), daysActive: b.daysActive, answers: b.answers, skills, weakWords, writingMistakes: b.writingMistakes as string[], actions }
  if (b.course !== undefined) {
    const { title, done, total, next } = (b.course ?? {}) as Record<string, unknown>
    if (!isStr(title, 120) || !isStr(next, 120) || !isInt(done, 0) || !isInt(total, 0)) return bad
    summary.course = { title, done, total, next }
  }
  return { ok: true, summary }
}

const NAMES = { vi: { zh: 'tiếng Trung', ko: 'tiếng Hàn' }, en: { zh: 'Chinese', ko: 'Korean' } } as const

/** What each button opens, so that the note's advice is about the buttons under it. */
const ACTION_MEANING: Record<'vi' | 'en', Record<ActionCode, string>> = {
  vi: { quick_review: 'ôn các từ đến hạn', difficult: 'ôn các từ hay sai', writing_mistakes: 'viết lại các chữ viết sai', next_lesson: 'học bài tiếp theo của khoá' },
  en: { quick_review: 'review the words that are due', difficult: 'practise the often-missed words', writing_mistakes: 'rewrite the characters written wrong', next_lesson: 'study the next lesson of the course' },
}
/** Home already has big cards for the review and the next lesson, so these come first. */
const PREFERRED: readonly ActionCode[] = ['difficult', 'writing_mistakes']

const PROMPT = {
  vi: (codes: string, preferred: string, studied: Studied) => `Bạn là giáo viên ${NAMES.vi[studied]}, viết nhận xét học tập hằng tuần cho một học viên đang học ${NAMES.vi[studied]}.
Dữ liệu là bản tóm tắt JSON:
- "daysActive" (số ngày có học) và "answers" (số câu đã trả lời) tính trong 7 ngày qua.
- "skills" là độ chính xác từng kỹ năng (meaning: nghĩa, pinyin, tones: thanh điệu) tính từ trước tới nay, không phải riêng tuần này; "accuracy" từ 0 đến 1.
- "weakWords" là các từ hay sai ("wrong" là số lần sai), "writingMistakes" là các chữ viết sai, "course" là khoá đang học ("done"/"total" bài, "next" là bài tiếp theo).
- Mọi số liệu chỉ là của ${NAMES.vi[studied]}: không nói tới ngôn ngữ khác.
Viết đúng 2 câu tiếng Việt, tổng cộng dưới 200 ký tự, giọng khích lệ và cụ thể: câu đầu nói việc nên làm tuần này, câu sau nói số liệu là lý do. Chỉ nói về số liệu có trong bản tóm tắt, không bịa thêm.
Chọn 1–2 mã gợi ý, chỉ trong các mã: ${codes}.${preferred && ` Ưu tiên: ${preferred}.`}
Việc nên làm trong nhận xét phải đúng là việc của các mã đã chọn; không viết tên mã vào nhận xét.
Chỉ trả về JSON đúng dạng {"text":"…","actions":["…"]}, không thêm chữ nào khác.`,
  en: (codes: string, preferred: string, studied: Studied) => `You are a ${NAMES.en[studied]} teacher writing a weekly study note for one learner of ${NAMES.en[studied]}.
The data is a JSON summary:
- "daysActive" (days studied) and "answers" (questions answered) cover the last 7 days.
- "skills" is the accuracy per skill (meaning, pinyin, tones) over all time (all-time, not just this week); "accuracy" is from 0 to 1.
- "weakWords" are often-missed words ("wrong" is the number of mistakes), "writingMistakes" are characters written wrong, "course" is the current course ("done"/"total" lessons, "next" is the next lesson).
- Every number is about ${NAMES.en[studied]} only: do not speak of another language.
Write exactly 2 sentences in English, under 200 characters in total, encouraging and specific: first what to do this week, then the numbers that are the reason. Only mention numbers that are in the summary; do not invent any.
Pick 1 or 2 action codes, only from: ${codes}.${preferred && ` Prefer: ${preferred}.`}
What the note says to do must be what the picked codes do; do not write the code names in the note.
Return only JSON shaped exactly {"text":"…","actions":["…"]}, with no other words.`,
}

export function buildInsightRequest(summary: InsightSummary, model: string, opts: { jsonMode: boolean }): ChatRequest {
  const { actions, language, studied, ...data } = summary
  const codes = actions.map((code) => `${code} (${ACTION_MEANING[language][code]})`).join(', ')
  const preferred = PREFERRED.filter((code) => actions.includes(code)).join(', ')
  const request: ChatRequest = {
    model,
    messages: [
      { role: 'system', content: PROMPT[language](codes, preferred, studied) },
      { role: 'user', content: JSON.stringify(data) },
    ],
    max_tokens: 1000,
  }
  return opts.jsonMode ? { ...request, response_format: { type: 'json_object' } } : request
}

/** What the table accepts. The prompt asks for much less; a longer reply is cut, not thrown away: it was paid for. */
export const INSIGHT_MAX_TEXT = 600

export function parseInsightReply(reply: unknown, allowed: readonly ActionCode[]): { text: string; actions: ActionCode[] } | null {
  const content = (reply as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content
  if (typeof content !== 'string') return null
  const json = extractJson(content) as { text?: unknown; actions?: unknown } | null
  const text = typeof json?.text === 'string' ? cutAtSentence(json.text.trim(), INSIGHT_MAX_TEXT) : ''
  if (text === '') return null
  const raw = Array.isArray(json?.actions) ? json.actions : []
  const actions = [...new Set(raw.filter((a): a is ActionCode => allowed.includes(a as ActionCode)))].slice(0, 2)
  return { text, actions }
}

/** The Monday (YYYY-MM-DD) of the week containing `now`, in Asia/Ho_Chi_Minh (UTC+7, no DST). */
export function weekOf(now: Date): string {
  const local = new Date(now.getTime() + 7 * 3600_000)
  const sinceMonday = (local.getUTCDay() + 6) % 7
  return new Date(local.getTime() - sinceMonday * 86400_000).toISOString().slice(0, 10)
}
