/** Plain TypeScript (no Deno APIs) so that vitest can test it. */

/** `en`: English text to translate (grammar titles, explanations, example hints). */
export type AiFillItem = { id: string; zh: string; pinyin?: string; context?: string; en?: string }
export type AiFillKind = 'reading' | 'topic_set' | 'grammar'

export const LIMITS = { items: 200, zh: 100, pinyin: 100, context: 300, en: 1000, total: 40000 }

export type AiFillRequest =
  | { ok: true; kind: AiFillKind; items: AiFillItem[] }
  | { ok: false; status: 400; error: 'bad_request' }

export { isAllowedKeySecret } from '../_shared/aiProvider.ts'

export function parseAiFillRequest(body: unknown): AiFillRequest {
  const bad = { ok: false, status: 400, error: 'bad_request' } as const
  if (typeof body !== 'object' || body === null) return bad
  const { kind, items } = body as { kind?: unknown; items?: unknown }
  if (kind !== 'reading' && kind !== 'topic_set' && kind !== 'grammar') return bad
  if (!Array.isArray(items) || items.length < 1 || items.length > LIMITS.items) return bad

  const ids = new Set<string>()
  const out: AiFillItem[] = []
  let total = 0
  for (const raw of items) {
    if (typeof raw !== 'object' || raw === null) return bad
    const { id, zh, pinyin, context, en } = raw as Record<string, unknown>
    if (typeof id !== 'string' || id.length < 1 || id.length > 100 || ids.has(id)) return bad
    if (typeof zh !== 'string' || zh.trim() === '' || zh.length > LIMITS.zh) return bad
    const item: AiFillItem = { id, zh }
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
  return { ok: true, kind, items: out }
}
