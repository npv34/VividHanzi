/** Plain TypeScript (no Deno APIs) so that vitest can test it. */
import type { AiFillItem, AiFillKind, ContentLanguage } from './request.ts'
import { extractJson } from '../_shared/aiProvider.ts'

// Moved to _shared; re-exported so the other ai-fill modules and tests keep their imports.
export { extractJson, providerExtras } from '../_shared/aiProvider.ts'

const SYSTEM_PROMPT = `Bạn là trợ lý dịch tiếng Trung sang tiếng Việt cho giáo viên.
Với mỗi mục có "pinyin" (là từ): viết nghĩa tiếng Việt ngắn gọn, đúng với câu trong "context" nếu có.
Với mỗi mục không có "pinyin" (là câu): viết bản dịch tiếng Việt tự nhiên.
Với mỗi mục có "en": dịch đoạn tiếng Anh trong "en" sang tiếng Việt ("zh" là chữ Hán đang được giải thích, giữ nguyên chữ Hán nếu có trong đoạn).
Chỉ trả về JSON đúng dạng {"items":[{"id":"…","vi":"…"}]}, mỗi id được cho đúng một mục, không thêm chữ nào khác.`

const KO_SYSTEM_PROMPT = `Bạn là trợ lý dịch tiếng Hàn sang tiếng Việt cho giáo viên.
Với mỗi mục có "word": true (là từ vựng): viết nghĩa tiếng Việt ngắn gọn của từ trong "zh", đúng với câu trong "context" nếu có.
Với các mục khác (là câu tiếng Hàn trong "zh"): viết bản dịch tiếng Việt tự nhiên.
Chỉ trả về JSON đúng dạng {"items":[{"id":"…","vi":"…"}]}, mỗi id được cho đúng một mục, không thêm chữ nào khác.`

/** Items per provider call: 200 items would overflow max_tokens. */
export const PROVIDER_BATCH = 50

export function splitForProvider<T>(items: T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += PROVIDER_BATCH) out.push(items.slice(i, i + PROVIDER_BATCH))
  return out
}

export function buildChatRequest(kind: AiFillKind, items: AiFillItem[], model: string, opts: { jsonMode?: boolean } = {}, language: ContentLanguage = 'zh') {
  const request = {
    model,
    messages: [
      { role: 'system' as const, content: `${language === 'ko' ? KO_SYSTEM_PROMPT : SYSTEM_PROMPT}\nLoại nội dung: ${kind}.` },
      { role: 'user' as const, content: JSON.stringify({ items }) },
    ],
    max_tokens: 4000 as number,
  }
  // Some providers reject response_format; the caller retries with jsonMode: false.
  return opts.jsonMode === false ? request : { ...request, response_format: { type: 'json_object' as const } }
}

export type ChatRequest = ReturnType<typeof buildChatRequest>

export function parseChatReply(body: unknown, askedIds: ReadonlySet<string>): { id: string; vi: string }[] | null {
  const content = (body as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content
  if (typeof content !== 'string') return null
  const items = (extractJson(content) as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) return null
  const out: { id: string; vi: string }[] = []
  for (const it of items) {
    const { id, vi } = (it ?? {}) as { id?: unknown; vi?: unknown }
    if (typeof id !== 'string' || !askedIds.has(id) || typeof vi !== 'string' || vi.trim() === '') continue
    out.push({ id, vi: vi.trim().slice(0, 500) })
  }
  return out
}
