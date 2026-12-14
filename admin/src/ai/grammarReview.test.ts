import { beforeEach, describe, expect, it } from 'vitest'
import type { ContentRow } from '../content/contentApi.ts'
import { text } from '../text.ts'
import { labelFor, loadReviews, saveReviews, type StoredReview } from './grammarReview.ts'

const row = (id: string, updatedAt = 't1', draft: unknown = { word: '是', pinyin: 'shi', title: { vi: 'Câu 是' }, pattern: 'A 是 B', explanation: { vi: 'Giải thích' }, examples: [{ zh: '我是学生。', translation: { vi: 'Tôi là học sinh.' } }] }) =>
  ({ id, kind: 'grammar', slug: id, draft, status: 'in_review', updatedAt }) as unknown as ContentRow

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
