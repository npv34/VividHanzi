import { useEffect, useRef, useState } from 'react'
import { useAccount } from '../account/accountContext.ts'
import { getSupabaseConfig, loadSupabaseClient } from '../account/supabase.ts'
import { useCourseLocks } from '../courses/courseLock.ts'
import { useCourseProgress } from '../courses/courseProgressContext.ts'
import { usePublishedCourses } from '../courses/usePublishedCourses.ts'
import { formatPinyin, getMeanings } from '../dictionary/dictionary.ts'
import { useDictionary } from '../dictionary/dictionaryContext.ts'
import { getStudyItem } from '../dictionary/studyItem.ts'
import { useProgress } from '../progress/progressContext.ts'
import type { ProgressData } from '../progress/types.ts'
import { useMeaningLanguage } from '../settings/settingsContext.ts'
import { toDateKey } from '../../lib/dates.ts'
import { readJson, writeJson } from '../../lib/storage.ts'
import { asActions, clearCachedInsight, loadCachedInsight, saveCachedInsight, type CachedInsight, type WeeklyInsight } from './insightCache.ts'
import { buildInsightSummary, weekOf } from './summary.ts'

/** Set (to the local day) after a call where the AI may have been billed and failed: no second try that day. */
const attemptKey = (userId: string) => `hanzivocab.insightAttempt.${userId}`

/**
 * This week's AI note, always through the function (so turning the feature off hides it):
 * the summary when eligible and not already failed today, else a peek that never calls AI.
 * The note of the last call shows meanwhile. `pending`: none yet this week, and one is probably on its way.
 * Neither when signed out or on any failure without a saved note.
 */
export function useWeeklyInsight(): { insight?: WeeklyInsight; pending: boolean } {
  const { enabled, user, loading } = useAccount()
  const userId = user?.id
  const { progress } = useProgress()
  const { progress: courseProgress } = useCourseProgress()
  const { courses: published, status } = usePublishedCourses({ anyLanguage: true })
  const { isOpen } = useCourseLocks()
  const courses = published.filter((c) => isOpen(c.slug))
  const dictionary = useDictionary()
  const language = useMeaningLanguage()
  const [saved, setSaved] = useState(loadCachedInsight)
  const [asked, setAsked] = useState(false)
  const started = useRef(false)
  // The effect reads the latest values without re-running (and re-calling) when they change
  const latest = useRef({ progress, courseProgress, courses, dictionary, language })
  useEffect(() => {
    latest.current = { progress, courseProgress, courses, dictionary, language }
  })
  const ready = status === 'ready'
  const keep = (next: CachedInsight | undefined) => {
    if (next) saveCachedInsight(next)
    else clearCachedInsight()
    setSaved(next)
  }
  // Signed out in another way than the button (an expired session): the note goes too
  const signedOut = !loading && !userId
  useEffect(() => {
    if (signedOut) clearCachedInsight()
  }, [signedOut])

  useEffect(() => {
    const config = getSupabaseConfig()
    if (!enabled || !userId || !config || !ready || started.current) return
    started.current = true // once per mount, also under StrictMode: a late result sets state harmlessly
    void (async () => {
      try {
        const client = await loadSupabaseClient(config)
        const now = new Date()
        const v = latest.current
        const summary = buildInsightSummary({
          progress: v.progress,
          courseProgress: v.courseProgress,
          courses: v.courses,
          language: v.language,
          now,
          describe: (id) => {
            const item = getStudyItem(v.dictionary, id)
            return item && { hanzi: item.entry.hanzi, pinyin: formatPinyin(item.entry), meaning: getMeanings(item.entry.meanings, v.language)[0] ?? '' }
          },
        })
        const today = toDateKey(now)
        const ask = summary !== null && readJson(attemptKey(userId)) !== today
        const { data, error } = await client.functions.invoke<{ text?: unknown; actions?: unknown }>('learner-insight', { body: ask ? summary : { peek: true } })
        if (error) {
          // A 4xx (disabled, no provider, bad request) never reached the AI; a 5xx or no response may have
          const status = (error as { context?: { status?: unknown } }).context?.status
          if (status === 409) keep({ userId, off: true }) // turned off, or no provider
          if (ask && !(typeof status === 'number' && status < 500)) writeJson(attemptKey(userId), today)
          return
        }
        if (typeof data?.text !== 'string') return keep(undefined)
        keep({ userId, week: weekOf(now), text: data.text, actions: asActions(data.actions) })
      } catch {
        // No note is better than a broken Home
      } finally {
        setAsked(true)
      }
    })()
  }, [enabled, userId, ready])

  // Until the session is known, what is saved is from whoever is signed in: signing out clears it
  const mine = enabled && saved && (userId ? saved.userId === userId : loading) ? saved : undefined
  if (mine && 'text' in mine && mine.week === weekOf(new Date())) return { insight: mine, pending: false }
  const mayComeSoon = getSupabaseConfig() !== null && enabled && !asked && (userId || mine) && !(mine && 'off' in mine)
  return { pending: Boolean(mayComeSoon) && hasEnoughToNote(progress) }
}

/** The same test as the summary's: under it, no note is written. */
function hasEnoughToNote(progress: ProgressData): boolean {
  return buildInsightSummary({ progress, courseProgress: {}, courses: [], describe: () => undefined, language: 'en', now: new Date() }) !== null
}
