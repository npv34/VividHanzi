import { useSyncExternalStore } from 'react'
import { scorer, type ScorerState } from './scorer.ts'

export function useScorer(): ScorerState {
  return useSyncExternalStore(scorer.subscribe, scorer.getState)
}
