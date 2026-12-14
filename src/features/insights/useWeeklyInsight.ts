import { useEffect, useRef, useState } from 'react'
import { useAccount } from '../account/accountContext.ts'
import { getSupabaseConfig, loadSupabaseClient } from '../account/supabase.ts'
import { useCourseProgress } from '../courses/courseProgressContext.ts'
import { usePublishedCourses } from '../courses/usePublishedCourses.ts'
import { formatPinyin, getMeanings } from '../dictionary/dictionary.ts'
import { useDictionary } from '../dictionary/dictionaryContext.ts'
import { getStudyItem } from '../dictionary/studyItem.ts'
import { useProgress } from '../progress/progressContext.ts'
import { useMeaningLanguage } from '../settings/settingsContext.ts'
import { ACTION_CODES, buildInsightSummary, weekOf, type ActionCode } from './summary.ts'

export type WeeklyInsight = { text: string; actions: ActionCode[] }

const asActions = (raw: unknown): ActionCode[] => (Array.isArray(raw) ? raw.filter((a): a is ActionCode => ACTION_CODES.includes(a as ActionCode)) : [])

/**
 * This week's AI note: this week's saved row, else one asked from the function when the
 * last 7 days have enough answers. Undefined while loading, signed out, or on any failure.
 */
export function useWeeklyInsight(): WeeklyInsight | undefined {
  const { enabled, user } = useAccount()
  const userId = user?.id
  const { progress } = useProgress()
  const { progress: courseProgress } = useCourseProgress()
  const { courses, status } = usePublishedCourses()
  const dictionary = useDictionary()
  const language = useMeaningLanguage()
  const [insight, setInsight] = useState<WeeklyInsight>()
  const started = useRef(false)
  // The effect reads the latest values without re-running (and re-calling) when they change
  const latest = useRef({ progress, courseProgress, courses, dictionary, language })
  useEffect(() => {
    latest.current = { progress, courseProgress, courses, dictionary, language }
  })
  const ready = status !== 'syncing'

  useEffect(() => {
    const config = getSupabaseConfig()
    if (!enabled || !userId || !config || !ready || started.current) return
    started.current = true // once per mount, also under StrictMode: a late result sets state harmlessly
    void (async () => {
      try {
        const client = await loadSupabaseClient(config)
        const now = new Date()
        const { data: rows, error } = await client.from('learner_insights').select('text,actions,week').order('week', { ascending: false }).limit(1)
        if (error) return
        const row = rows?.[0] as { text: string; actions: unknown; week: string } | undefined
        if (row && row.week === weekOf(now)) {
          setInsight({ text: row.text, actions: asActions(row.actions) })
          return
        }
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
        if (!summary) return
        const { data, error: invokeError } = await client.functions.invoke<{ text: string; actions: unknown }>('learner-insight', { body: summary })
        if (invokeError || typeof data?.text !== 'string') return
        setInsight({ text: data.text, actions: asActions(data.actions) })
      } catch {
        // No note is better than a broken Home
      }
    })()
  }, [enabled, userId, ready])

  return enabled && userId ? insight : undefined
}
