/** Plain TypeScript (no Deno APIs) so that vitest can test it. */

/** `en`: English text to translate (grammar titles, explanations, example hints). */
/** `zh`: the text to translate, Chinese or (with `language: 'ko'`) Korean; `word`: a Korean vocabulary word, not a sentence. */
export type AiFillItem = { id: string; zh: string; pinyin?: string; context?: string; en?: string; word?: true }
export type AiFillKind = 'reading' | 'topic_set' | 'grammar'

export const LIMITS = { items: 200, zh: 100, pinyin: 100, context: 300, en: 1000, total: 40000 }

/** The language taught; unset (apps sent before) is Chinese. */
export type ContentLanguage = 'zh' | 'ko'

/** `language` of a request: unset is Chinese; anything but zh/ko is refused (null). */
export function parseLanguage(value: unknown): { language?: ContentLanguage } | null {
  if (value === undefined) return {}
  return value === 'zh' || value === 'ko' ? { language: value } : null
}

export type AiFillRequest =
  | { ok: true; kind: AiFillKind; items: AiFillItem[]; language?: ContentLanguage }
  | { ok: false; status: 400; error: 'bad_request' }

export { isAllowedKeySecret } from '../_shared/aiProvider.ts'

export function parseAiFillRequest(body: unknown): AiFillRequest {
  const bad = { ok: false, status: 400, error: 'bad_request' } as const
  if (typeof body !== 'object' || body === null) return bad
  const { kind, items } = body as { kind?: unknown; items?: unknown }
  const language = parseLanguage((body as { language?: unknown }).language)
  if (!language) return bad
  if (kind !== 'reading' && kind !== 'topic_set' && kind !== 'grammar') return bad
  if (!Array.isArray(items) || items.length < 1 || items.length > LIMITS.items) return bad

  const ids = new Set<string>()
  const out: AiFillItem[] = []
  let total = 0
  for (const raw of items) {
    if (typeof raw !== 'object' || raw === null) return bad
    const { id, zh, pinyin, context, en, word } = raw as Record<string, unknown>
    if (typeof id !== 'string' || id.length < 1 || id.length > 100 || ids.has(id)) return bad
    if (typeof zh !== 'string' || zh.trim() === '' || zh.length > LIMITS.zh) return bad
    const item: AiFillItem = { id, zh, ...(word === true && { word: true as const }) }
    for (const [key, value] of [['pinyin', pinyin], ['context', context], ['en', en]] as const) {
      if (value === undefined) continue
      if (typeof value !== 'string' || value.length > LIMITS[key]) return bad
      item[key] = value
    }
    ids.add(id)
    total += zh.length + (item.pinyin?.length ?? 0) + (item.context?.length ?? 0) + (item.en?.length ?? 0)
    if (total > LIMITS.total) return bad
    out.push(item)
  }
  return { ok: true, kind, items: out, ...language }
}
