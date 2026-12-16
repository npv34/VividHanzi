import { createContext, use } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

export type LectureAskValue = {
  /** `loading`: the first peek is on its way; `off`: unavailable (admin switch, no project, failed peek). */
  status: 'loading' | 'off' | 'on'
  online: boolean
  signedIn: boolean
  lesson: string
  /** Questions left today; undefined when not known (a guest, or offline). */
  remaining: number | undefined
  setRemaining: (remaining: number) => void
  hide: () => void
  client: () => Promise<SupabaseClient>
}

/** Null outside a lecture the learner is playing (the admin preview): no way to ask. */
export const LectureAskContext = createContext<LectureAskValue | null>(null)

export const useLectureAsk = () => use(LectureAskContext)
