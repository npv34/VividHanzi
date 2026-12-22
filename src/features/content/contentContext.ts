import { createContext, use } from 'react'
import type { PublishedContent } from './types.ts'

export interface PublishedContentState {
  items: readonly PublishedContent[]
  status: 'idle' | 'syncing' | 'ready'
  /** The cached content has been read (or reading failed); always true without Supabase. */
  cacheRead: boolean
  /** A first visit with only the courses here so far: a lesson would come out without its grammar notes. */
  partial?: true
  /** A first visit before the courses arrive: the languages they teach, from the index (see the language chooser). */
  courseLanguages?: readonly string[]
}

export const ContentContext = createContext<PublishedContentState | null>(null)

export function usePublishedContent(): PublishedContentState {
  const state = use(ContentContext)
  if (!state) throw new Error('usePublishedContent must be used within <ContentProvider>')
  return state
}
