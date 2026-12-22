import { useMemo } from 'react'
import { toStudySet } from '../customSets/customSets.ts'
import { useCustomSets } from '../customSets/customSetsContext.ts'
import { usePublishedContent } from '../content/contentContext.ts'
import { useSettings } from '../settings/settingsContext.ts'
import { getAppStudySets } from './appStudySets.ts'
import { mergeTopicSets, publishedTopicSets } from './mergeTopicSets.ts'
import type { StudySet } from './types.ts'

/** All sets: the app's (HSK and topics) and the user's, with the same model. */
export function useStudySets(): readonly StudySet[] {
  const { customSets } = useCustomSets()
  const { items } = usePublishedContent()
  const { settings } = useSettings()
  const language = settings.meaningLanguage
  return useMemo(
    () => [
      ...mergeTopicSets(getAppStudySets(), publishedTopicSets(items, language)),
      ...customSets.map(toStudySet),
    ],
    [customSets, items, language],
  )
}
