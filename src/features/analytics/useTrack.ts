import { useCallback } from 'react'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'
import { useSettings } from '../settings/settingsContext.ts'
import { sendEvent, type LearnerEvent } from './events.ts'

/** Counts an event of the language being studied, unless the learner turned it off in Settings. */
export function useTrack(): (event: LearnerEvent) => void {
  const { shareUsage } = useSettings().settings
  const { code } = useLanguagePack()
  return useCallback((event) => shareUsage !== false && sendEvent(event, code), [shareUsage, code])
}
