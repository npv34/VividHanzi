import type { ContentRow } from '../content/contentApi.ts'
import { text } from '../text.ts'

/** v2 drops the labels made while the prompt wrongly flagged the toneless pinyin of grammar notes. */
export const REVIEW_STORAGE_KEY = 'vividhanzi.admin.contentReview.v2'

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
