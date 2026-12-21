import { useMemo } from 'react'
import { useCourseProgress } from '../courses/courseProgressContext.ts'
import { usePublishedCourses } from '../courses/usePublishedCourses.ts'
import { useSettings } from '../settings/settingsContext.ts'
import { useStudySets } from '../studySets/useStudySets.ts'
import type { StudySet } from '../studySets/types.ts'
import { courseMeanings } from './courseMeanings.ts'
import { buildMeaningIndex, createMeaningResolver, type MeaningResolver } from './resolveMeaning.ts'

/** Every set, after the courses the learner has started: a word is asked with the meaning its lesson taught. */
function useMeaningSets(): readonly StudySet[] {
  const studySets = useStudySets()
  const { courses } = usePublishedCourses({ anyLanguage: true })
  const { progress } = useCourseProgress()
  return useMemo(() => [...courses.filter((c) => progress[c.slug]).map(courseMeanings), ...studySets], [courses, progress, studySets])
}

/**
 * A function that builds a resolver from the language and sets of the moment
 * it is called. A session calls it once when it is created (and again for a
 * restart), so changing the language later never alters a session in
 * progress; the next session uses the new one. Call the returned function
 * only when a session is created (initializer or event handler), never during
 * render for display.
 */
export function useMeaningResolverFactory(setId: string | null): () => MeaningResolver {
  const sets = useMeaningSets()
  const { meaningLanguage } = useSettings().settings
  return () => createMeaningResolver({ language: meaningLanguage, setId }, buildMeaningIndex(sets))
}

/** A resolver that follows the settings: for pages that are not a session (the set word list). */
export function useCurrentMeaningResolver(setId: string | null): MeaningResolver {
  const sets = useMeaningSets()
  const { meaningLanguage } = useSettings().settings
  return useMemo(
    () => createMeaningResolver({ language: meaningLanguage, setId }, buildMeaningIndex(sets)),
    [sets, meaningLanguage, setId],
  )
}
