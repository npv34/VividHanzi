import type { CourseContent } from '../../../src/features/content/course.ts'
import { HANGUL_PROGRESS } from '../../../src/features/hangul/groups.ts'
import { courseProgress } from '../../../src/features/courses/coursePath.ts'
import { withLegacyParts } from '../../../src/features/courses/path.ts'
import type { ClassCourse, MemberProgress } from './classesApi.ts'

export const STALE_DAYS = 7

export type CourseCell = { slug: string; done: number; total: number } | { slug: string; unpublished: true }
export interface ProgressRow {
  userId: string
  email: string
  displayName: string | null
  syncedAt: string | null
  lastLessonAt: string | null
  notStarted: boolean
  stale: boolean
  cells: CourseCell[]
  insightText: string | null
  insightWeek: string | null
}

/** Whole calendar days in local time, never negative. */
export function daysBetween(iso: string, now: Date): number {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.max(0, Math.round((day(now) - day(new Date(iso))) / 86400000))
}

export function buildProgressRows(
  members: MemberProgress[],
  courses: ClassCourse[],
  contents: Map<string, CourseContent>,
  now: Date,
): ProgressRow[] {
  const nowIso = now.toISOString()
  const rows = members.map((m): ProgressRow => {
    let last = null as string | null
    const cells = courses.map((c): CourseCell => {
      const state = m.courses?.[c.slug]
      for (const l of Object.values(state?.lessons ?? {})) if (!last || l.at > last) last = l.at
      const content = c.published ? contents.get(c.slug) : undefined
      if (!content) return { slug: c.slug, unpublished: true }
      return { slug: c.slug, ...courseProgress(content, withLegacyParts(content, state, m.courses?.[HANGUL_PROGRESS])) }
    })
    const lastLessonAt = last !== null && last > nowIso ? nowIso : last
    const notStarted = lastLessonAt === null
    return {
      userId: m.userId,
      email: m.email,
      displayName: m.displayName,
      syncedAt: m.syncedAt,
      lastLessonAt,
      notStarted,
      stale: !notStarted && daysBetween(lastLessonAt, now) >= STALE_DAYS,
      cells,
      insightText: m.insightText,
      insightWeek: m.insightWeek,
    }
  })
  // Never synced, then synced but not started, then oldest activity first.
  const rank = (r: ProgressRow) => (r.syncedAt === null ? 0 : r.notStarted ? 1 : 2)
  return rows.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.lastLessonAt ?? '').localeCompare(b.lastLessonAt ?? '') ||
      a.email.localeCompare(b.email),
  )
}
