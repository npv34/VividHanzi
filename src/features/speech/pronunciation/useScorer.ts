import { useSyncExternalStore } from 'react'
import { scorer, type ScorerClient, type ScorerState } from './scorer.ts'

/** The state of the checker, or of another model with the same client (the recognizer). */
export function useScorer(client: Pick<ScorerClient, 'subscribe' | 'getState'> = scorer): ScorerState {
  return useSyncExternalStore(client.subscribe, client.getState)
}
