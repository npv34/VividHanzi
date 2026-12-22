import { useEffect, useMemo, useRef, useState } from 'react'
import { useAccount } from '../account/accountContext.ts'
import { getSupabaseConfig, loadSupabaseClient } from '../account/supabase.ts'
import { useCourseLocks } from '../courses/courseLock.ts'
import { useCourseProgress } from '../courses/courseProgressContext.ts'
import { usePublishedCourses } from '../courses/usePublishedCourses.ts'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'
import { activityInLanguage, progressInLanguage } from '../../languages/practice.ts'
import type { LanguageCode } from '../../languages/types.ts'
import { formatPinyin, getMeanings } from '../dictionary/dictionary.ts'
import { useDictionary, useDictionaryStore } from '../dictionary/dictionaryContext.ts'
import { getStudyItem } from '../dictionary/studyItem.ts'
import { useProgress } from '../progress/progressContext.ts'
import type { ProgressData } from '../progress/types.ts'
import { useMeaningLanguage } from '../settings/settingsContext.ts'
import { toDateKey } from '../../lib/dates.ts'
import { readJson, writeJson } from '../../lib/storage.ts'
import { asActions, clearCachedInsight, loadCachedInsight, saveCachedInsight, type CachedInsight, type WeeklyInsight } from './insightCache.ts'
import { buildInsightSummary, weekOf } from './summary.ts'

/** Set (to the local day) after a call where the AI may have been billed and failed: no second try that day. */
const attemptKey = (userId: string, studied: LanguageCode) => `hanzivocab.insightAttempt.${userId}${studied === 'ko' ? '.ko' : ''}`

/**
 * This week's AI note, always through the function (so turning the feature off hides it):
 * the summary when eligible and not already failed today, else a peek that never calls AI.
 * The note of the last call shows meanwhile. `pending`: none yet this week, and one is probably on its way.
 * Neither when signed out or on any failure without a saved note.
 */
export function useWeeklyInsight(): { insight?: WeeklyInsight; pending: boolean } {
  const { enabled, user, loading } = useAccount()
  const userId = user?.id
  // The note is about the language being studied: its words, answers and courses
  const { code } = useLanguagePack()
  const { progress: all } = useProgress()
  const progress = useMemo(() => ({ ...progressInLanguage(all, code), activity: activityInLanguage(all.activity, code) }), [all, code])
  const { progress: courseProgress } = useCourseProgress()
  const { courses: published, status } = usePublishedCourses()
  const { isOpen } = useCourseLocks()
  const courses = published.filter((c) => isOpen(c.slug))
  const dictionary = useDictionary()
  const { hasBase } = useDictionaryStore()
  const language = useMeaningLanguage()
  const [saved, setSaved] = useState(loadCachedInsight)
  const [asked, setAsked] = useState(false)
  // Asked once per mount and per language: a switch on Home keeps it mounted
  const started = useRef<LanguageCode>(undefined)
  // The effect reads the latest values without re-running (and re-calling) when they change
  const latest = useRef({ progress, courseProgress, courses, dictionary, language, code })
  useEffect(() => {
    latest.current = { progress, courseProgress, courses, dictionary, language, code }
  })
  // Home shows before the HSK data (see AppLayout): the note names the words, so it waits for it
  const ready = status === 'ready' && hasBase()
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
    if (!enabled || !userId || !config || !ready || started.current === code) return
    started.current = code // once per mount, also under StrictMode: a late result sets state harmlessly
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
          studied: v.code,
          now,
          describe: (id) => {
            const item = getStudyItem(v.dictionary, id)
            return item && { hanzi: item.entry.hanzi, pinyin: formatPinyin(item.entry), meaning: getMeanings(item.entry.meanings, v.language)[0] ?? '' }
          },
        })
        const today = toDateKey(now)
        const ask = summary !== null && readJson(attemptKey(userId, v.code)) !== today
        const { data, error } = await client.functions.invoke<{ text?: unknown; actions?: unknown }>('learner-insight', { body: ask ? summary : { peek: true, studied: v.code } })
        if (error) {
          // A 4xx (disabled, no provider, bad request) never reached the AI; a 5xx or no response may have
          const status = (error as { context?: { status?: unknown } }).context?.status
          if (status === 409) keep({ userId, studied: v.code, off: true }) // turned off, or no provider
          if (ask && !(typeof status === 'number' && status < 500)) writeJson(attemptKey(userId, v.code), today)
          return
        }
        if (typeof data?.text !== 'string') return keep(undefined)
        keep({ userId, studied: v.code, week: weekOf(now), text: data.text, actions: asActions(data.actions) })
      } catch {
        // No note is better than a broken Home
      } finally {
        setAsked(true)
      }
    })()
  }, [enabled, userId, ready, code])

  // Until the session is known, what is saved is from whoever is signed in: signing out clears it
  const ofCode = saved && ('off' in saved || (saved.studied ?? 'zh') === code) ? saved : undefined
  const mine = enabled && ofCode && (userId ? ofCode.userId === userId : loading) ? ofCode : undefined
  if (mine && 'text' in mine && mine.week === weekOf(new Date())) return { insight: mine, pending: false }
  const mayComeSoon = getSupabaseConfig() !== null && enabled && !asked && (userId || mine) && !(mine && 'off' in mine)
  return { pending: Boolean(mayComeSoon) && hasEnoughToNote(progress) }
}

/** The same test as the summary's: under it, no note is written. */
function hasEnoughToNote(progress: ProgressData): boolean {
  return buildInsightSummary({ progress, courseProgress: {}, courses: [], describe: () => undefined, language: 'en', now: new Date() }) !== null
}
