import type { SupabaseClient } from '@supabase/supabase-js'
import { toAdminApiError } from '../lib/apiError.ts'

/** One lesson (or part) over the days asked: from the anonymous counts the learner app sends (learner_events). */
export interface LessonStat {
  course: string
  lesson: string
  opens: number
  finishes: number
  exits: number
  devices: number
  /** Mean first-try score of the finishes, 0-1; null without one. */
  avgScore: number | null
}

/** One day: devices that used the app, and practice sessions opened by kind. */
export interface DayStat {
  day: string
  devices: number
  practice: Record<string, number>
}

export async function getLessonStats(client: SupabaseClient, days: number): Promise<LessonStat[]> {
  const { data, error } = await client.rpc('learner_lesson_stats', { p_days: days })
  if (error) throw toAdminApiError(error)
  return ((data ?? []) as { course: string; lesson: string | null; opens: number; finishes: number; exits: number; devices: number; avg_score: number | null }[]).map((row) => ({
    course: row.course,
    lesson: row.lesson ?? '',
    opens: Number(row.opens),
    finishes: Number(row.finishes),
    exits: Number(row.exits),
    devices: Number(row.devices),
    avgScore: row.avg_score === null ? null : Number(row.avg_score),
  }))
}

export async function getDayStats(client: SupabaseClient, days: number): Promise<DayStat[]> {
  const { data, error } = await client.rpc('learner_activity_stats', { p_days: days })
  if (error) throw toAdminApiError(error)
  return ((data ?? []) as { day: string; devices: number; practice: Record<string, number> | null }[]).map((row) => ({
    day: row.day,
    devices: Number(row.devices),
    practice: row.practice ?? {},
  }))
}
