import { GRAMMAR_REVIEW_MAX_NOTES, REVIEW_LIMITS, type ReviewNote, type ReviewResult } from '../../../supabase/functions/ai-fill/grammarReview.ts'
import type { ContentRow } from '../content/contentApi.ts'
import { text } from '../text.ts'

export const REVIEW_STORAGE_KEY = 'vividhanzi.admin.grammarReview'

/** An AI verdict for one version of a note: it no longer applies once `updatedAt` changes. */
export interface StoredReview {
  updatedAt: string
  ok: boolean
  issues: string[]
}
export type ReviewLabel = { state: 'ok' } | { state: 'flagged'; issues: string[] } | { state: 'pending' }

const isStored = (v: unknown): v is StoredReview => {
  const r = v as StoredReview | null
  return typeof r === 'object' && r !== null && typeof r.updatedAt === 'string' && typeof r.ok === 'boolean' && Array.isArray(r.issues) && r.issues.every((i) => typeof i === 'string')
}

export function loadReviews(storage: Storage = localStorage): Record<string, StoredReview> {
  try {
    const saved: unknown = JSON.parse(storage.getItem(REVIEW_STORAGE_KEY) ?? '{}')
    if (typeof saved !== 'object' || saved === null) return {}
    return Object.fromEntries(Object.entries(saved).filter(([, v]) => isStored(v))) as Record<string, StoredReview>
  } catch {
    return {}
  }
}

export function saveReviews(reviews: Record<string, StoredReview>, storage: Storage = localStorage): void {
  try {
    storage.setItem(REVIEW_STORAGE_KEY, JSON.stringify(reviews))
  } catch {
    // Storage full or blocked: the labels just won't survive a reload
  }
}

export function labelFor(row: Pick<ContentRow, 'id' | 'updatedAt'>, reviews: Record<string, StoredReview>): ReviewLabel {
  const review = reviews[row.id]
  if (!review || review.updatedAt !== row.updatedAt) return { state: 'pending' }
  if (review.ok) return { state: 'ok' }
  return { state: 'flagged', issues: review.issues.length > 0 ? review.issues : [text.aiReview.noReason] }
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const vi = (v: unknown, max: number) => str((v as { vi?: unknown } | null)?.vi, max)

/** The draft as the AI reads it: Vietnamese texts, missing fields empty, cut to the server's limits so one long note can't fail its batch. */
export function toReviewNote(row: ContentRow): ReviewNote {
  const d = (row.draft ?? {}) as Record<string, unknown>
  const examples = Array.isArray(d.examples) ? d.examples.slice(0, REVIEW_LIMITS.examples) : []
  return {
    id: row.id,
    word: str(d.word, REVIEW_LIMITS.word),
    pinyin: str(d.pinyin, REVIEW_LIMITS.pinyin),
    title: vi(d.title, REVIEW_LIMITS.title),
    pattern: str(d.pattern, REVIEW_LIMITS.pattern),
    explanation: vi(d.explanation, REVIEW_LIMITS.explanation),
    examples: examples.map((e) => ({
      zh: str((e as { zh?: unknown } | null)?.zh, REVIEW_LIMITS.zh),
      translation: vi((e as { translation?: unknown } | null)?.translation, REVIEW_LIMITS.translation),
    })),
  }
}

/** Reviews `rows` in batches, one AI call each; stops on abort or at the first error, keeping earlier batches. */
export async function runReview(
  rows: ContentRow[],
  call: (notes: ReviewNote[]) => Promise<ReviewResult[]>,
  opts: { onBatch: (reviews: Record<string, StoredReview>, done: number) => void; signal?: AbortSignal },
): Promise<{ error?: unknown }> {
  for (let start = 0; start < rows.length; start += GRAMMAR_REVIEW_MAX_NOTES) {
    if (opts.signal?.aborted) return {}
    const batch = rows.slice(start, start + GRAMMAR_REVIEW_MAX_NOTES)
    let results: ReviewResult[]
    try {
      results = await call(batch.map(toReviewNote))
    } catch (error) {
      return { error }
    }
    const updatedAt = new Map(batch.map((r) => [r.id, r.updatedAt]))
    const reviews: Record<string, StoredReview> = {}
    for (const r of results) {
      const at = updatedAt.get(r.id)
      if (at !== undefined) reviews[r.id] = { updatedAt: at, ok: r.ok, issues: r.issues }
    }
    opts.onBatch(reviews, start + batch.length)
  }
  return {}
}
