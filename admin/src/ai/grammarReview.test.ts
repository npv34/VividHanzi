import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ContentRow } from '../content/contentApi.ts'
import { text } from '../text.ts'
import { AiFillError } from './aiApi.ts'
import { labelFor, loadReviews, runReview, saveReviews, toReviewNote, type StoredReview } from './grammarReview.ts'

const row = (id: string, updatedAt = 't1', draft: unknown = { word: '是', pinyin: 'shi', title: { vi: 'Câu 是' }, pattern: 'A 是 B', explanation: { vi: 'Giải thích' }, examples: [{ zh: '我是学生。', translation: { vi: 'Tôi là học sinh.' } }] }) =>
  ({ id, kind: 'grammar', slug: id, draft, status: 'in_review', updatedAt }) as unknown as ContentRow
const rows = (n: number) => Array.from({ length: n }, (_, i) => row(`g${i}`))

beforeEach(() => localStorage.clear())

describe('labelFor', () => {
  const reviews: Record<string, StoredReview> = {
    a: { updatedAt: 't1', ok: true, issues: [] },
    b: { updatedAt: 't1', ok: false, issues: ['Sai ví dụ'] },
    c: { updatedAt: 't1', ok: false, issues: [] },
  }
  it('is ok, flagged with issues, or flagged with "no reason"', () => {
    expect(labelFor(row('a'), reviews)).toEqual({ state: 'ok' })
    expect(labelFor(row('b'), reviews)).toEqual({ state: 'flagged', issues: ['Sai ví dụ'] })
    expect(labelFor(row('c'), reviews)).toEqual({ state: 'flagged', issues: [text.aiReview.noReason] })
  })
  it('is pending without a result or once the note changed', () => {
    expect(labelFor(row('z'), reviews)).toEqual({ state: 'pending' })
    expect(labelFor(row('a', 't2'), reviews)).toEqual({ state: 'pending' })
  })
})

describe('storage', () => {
  it('saves and loads; a broken entry is dropped', () => {
    saveReviews({ a: { updatedAt: 't1', ok: true, issues: [] } })
    expect(loadReviews()).toEqual({ a: { updatedAt: 't1', ok: true, issues: [] } })
    localStorage.setItem('vividhanzi.admin.grammarReview', JSON.stringify({ a: { ok: 'x' }, b: { updatedAt: 't', ok: false, issues: ['x'] } }))
    expect(loadReviews()).toEqual({ b: { updatedAt: 't', ok: false, issues: ['x'] } })
    localStorage.setItem('vividhanzi.admin.grammarReview', 'not json')
    expect(loadReviews()).toEqual({})
  })
})

describe('toReviewNote', () => {
  it('takes the Vietnamese texts; missing fields are empty', () => {
    expect(toReviewNote(row('a'))).toEqual({ id: 'a', word: '是', pinyin: 'shi', title: 'Câu 是', pattern: 'A 是 B', explanation: 'Giải thích', examples: [{ zh: '我是学生。', translation: 'Tôi là học sinh.' }] })
    expect(toReviewNote(row('b', 't1', {}))).toEqual({ id: 'b', word: '', pinyin: '', title: '', pattern: '', explanation: '', examples: [] })
  })
})

describe('toReviewNote limits', () => {
  it('cuts fields and examples to what the server accepts, so one long note cannot block a batch', () => {
    const long = row('L', 't1', { word: '是', title: { vi: 't' }, explanation: { vi: 'x'.repeat(5000) }, examples: Array.from({ length: 12 }, () => ({ zh: '我'.repeat(400), translation: { vi: 'v' } })) })
    const n = toReviewNote(long)
    expect(n.explanation).toHaveLength(4000)
    expect(n.examples).toHaveLength(8)
    expect(n.examples[0]!.zh).toHaveLength(300)
  })
})

describe('runReview', () => {
  it('sends batches of 10 and reports each with the row updatedAt; missing notes stay out', async () => {
    const call = vi.fn(async (notes: { id: string }[]) => notes.filter((n) => n.id !== 'g3').map((n) => ({ id: n.id, ok: true, issues: [] })))
    const onBatch = vi.fn()
    expect(await runReview(rows(23), call, { onBatch })).toEqual({})
    expect(call.mock.calls.map(([notes]) => notes.length)).toEqual([10, 10, 3])
    expect(onBatch).toHaveBeenCalledTimes(3)
    const [first, done] = onBatch.mock.calls[0]!
    expect(done).toBe(10)
    expect(first.g0).toEqual({ updatedAt: 't1', ok: true, issues: [] })
    expect('g3' in first).toBe(false)
  })

  it('stops at the first error and keeps earlier batches', async () => {
    const error = new AiFillError('daily_limit')
    const call = vi.fn().mockResolvedValueOnce([{ id: 'g0', ok: true, issues: [] }]).mockRejectedValueOnce(error)
    const onBatch = vi.fn()
    expect(await runReview(rows(25), call, { onBatch })).toEqual({ error })
    expect(call).toHaveBeenCalledTimes(2)
    expect(onBatch).toHaveBeenCalledTimes(1)
  })

  it('stops before the next batch once aborted', async () => {
    const controller = new AbortController()
    const call = vi.fn(async () => {
      controller.abort()
      return []
    })
    await runReview(rows(25), call, { onBatch: () => {}, signal: controller.signal })
    expect(call).toHaveBeenCalledTimes(1)
  })
})
