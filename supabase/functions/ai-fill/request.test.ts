import { describe, expect, it } from 'vitest'
import { isAllowedKeySecret, LIMITS, parseAiFillRequest } from './request.ts'

const bad = { ok: false, status: 400, error: 'bad_request' }
const req = (items: unknown, kind: unknown = 'reading') => parseAiFillRequest({ kind, items })

describe('parseAiFillRequest', () => {
  it('accepts a valid request', () => {
    expect(req([{ id: 'a', zh: '你好', pinyin: 'nǐ hǎo', context: 'x' }, { id: 'b', zh: '好' }])).toEqual({
      ok: true, kind: 'reading', items: [{ id: 'a', zh: '你好', pinyin: 'nǐ hǎo', context: 'x' }, { id: 'b', zh: '好' }],
    })
    expect(req([{ id: 'a', zh: '好' }], 'topic_set')).toMatchObject({ ok: true, kind: 'topic_set' })
  })
  it('rejects bad shapes, unknown kind, zero items, blank zh', () => {
    expect(parseAiFillRequest(null)).toEqual(bad)
    expect(req([{ id: 'a', zh: '好' }], 'other')).toEqual(bad)
    expect(req('x')).toEqual(bad)
    expect(req([])).toEqual(bad)
    expect(req([{ id: 'a', zh: '  ' }])).toEqual(bad)
    expect(req([{ id: 1, zh: '好' }])).toEqual(bad)
  })
  it('rejects duplicate ids and bad id length', () => {
    expect(req([{ id: 'a', zh: '好' }, { id: 'a', zh: '好' }])).toEqual(bad)
    expect(req([{ id: '', zh: '好' }])).toEqual(bad)
    expect(req([{ id: 'x'.repeat(100), zh: '好' }]).ok).toBe(true)
    expect(req([{ id: 'x'.repeat(101), zh: '好' }])).toEqual(bad)
  })
  it('enforces item and field limits at the boundary', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `i${i}`, zh: '好' }))
    expect(req(many(LIMITS.items)).ok).toBe(true)
    expect(req(many(LIMITS.items + 1))).toEqual(bad)
    for (const f of ['zh', 'pinyin', 'context'] as const) {
      const mk = (n: number) => [{ id: 'a', zh: '好', [f]: '好'.repeat(n) }]
      expect(req(mk(LIMITS[f])).ok).toBe(true)
      expect(req(mk(LIMITS[f] + 1))).toEqual(bad)
    }
  })
  it('enforces the total size', () => {
    // 200 items x (100+100+300) = 100000 > 40000; 80 full items = 40000 exactly
    const full = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `i${i}`, zh: 'a'.repeat(100), pinyin: 'a'.repeat(100), context: 'a'.repeat(300) }))
    expect(req(full(80)).ok).toBe(true)
    expect(req(full(81))).toEqual(bad)
  })
})

describe('isAllowedKeySecret', () => {
  it('only allows AI_KEY_ names', () => {
    expect(isAllowedKeySecret('AI_KEY_DEEPSEEK')).toBe(true)
    expect(isAllowedKeySecret('SUPABASE_SERVICE_ROLE_KEY')).toBe(false)
    expect(isAllowedKeySecret('AI_KEY_')).toBe(false)
    expect(isAllowedKeySecret('AI_KEY_a')).toBe(false)
    expect(isAllowedKeySecret('XAI_KEY_A')).toBe(false)
  })
})

describe('grammar requests', () => {
  it('accepts kind grammar and an en text up to the limit', () => {
    expect(req([{ id: 'title', zh: '把', en: 'The 把 construction' }], 'grammar')).toEqual({
      ok: true, kind: 'grammar', items: [{ id: 'title', zh: '把', en: 'The 把 construction' }],
    })
    expect(req([{ id: 'e', zh: '把', en: 'x'.repeat(LIMITS.en) }], 'grammar')).toMatchObject({ ok: true })
  })

  it('rejects an en text over the limit or of the wrong type', () => {
    expect(req([{ id: 'e', zh: '把', en: 'x'.repeat(LIMITS.en + 1) }], 'grammar')).toEqual(bad)
    expect(req([{ id: 'e', zh: '把', en: 3 }], 'grammar')).toEqual(bad)
  })

  it('counts en in the total size', () => {
    const items = Array.from({ length: 41 }, (_, i) => ({ id: `e${i}`, zh: '把', en: 'x'.repeat(LIMITS.en - 1) }))
    expect(req(items, 'grammar')).toEqual(bad)
  })

  it('reads the language of the content, Chinese when none is given, and refuses an unknown one', () => {
    expect(parseAiFillRequest({ kind: 'reading', items: [{ id: 'a', zh: '사과', word: true }], language: 'ko' })).toEqual({ ok: true, kind: 'reading', items: [{ id: 'a', zh: '사과', word: true }], language: 'ko' })
    expect('language' in (req([{ id: 'a', zh: '好' }]) as object)).toBe(false)
    expect(parseAiFillRequest({ kind: 'reading', items: [{ id: 'a', zh: '好' }], language: 'ja' })).toEqual(bad)
  })
})
