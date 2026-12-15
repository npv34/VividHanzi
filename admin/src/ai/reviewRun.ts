import type { ReviewResult } from '../../../supabase/functions/ai-fill/contentReview.ts'
import type { RowPlan } from './contentReview.ts'

/** One run of the AI review, as the dialog shows it. */
export interface ReviewRun {
  rows: { title: string; plan: RowPlan }[]
  /** Calls finished, of `total`. */
  done: number
  total: number
  /** Ids of the parts in the call going on. */
  reading: string[]
  /** Parts already asked about; `null` = the reply left it out. */
  results: Record<string, ReviewResult | null>
  state: 'running' | 'stopping' | 'stopped' | 'finished' | 'failed'
  /** Why it failed. */
  message?: string
}

export const isRunning = (run: ReviewRun | null) => run?.state === 'running' || run?.state === 'stopping'
