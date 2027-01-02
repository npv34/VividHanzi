import type { LanguageCode } from '../../languages/types.ts'
import { HANGUL_PROGRESS } from '../hangul/groups.ts'
import type { ContentLanguage } from '../content/types.ts'
import type { CourseContent } from '../content/course.ts'
import { pickLocalized } from '../content/localized.ts'
import { courseProgress } from '../courses/coursePath.ts'
import type { CourseProgress } from '../courses/progress.ts'
import { activeCourseSlug, continueLesson, withLegacyParts } from '../courses/path.ts'
import type { StudyItemId } from '../dictionary/studyItem.ts'
import { MIN_SKILL_ANSWERS } from '../practice/adaptive.ts'
import { getWritingMistakeIds, hanziOfId } from '../practice/writing.ts'
import { summarizeSkills } from '../progress/skills.ts'
import { getDifficultItems, getRecentActivity } from '../progress/stats.ts'
import type { ProgressData } from '../progress/types.ts'

// Mirrors supabase/functions/learner-insight/insight.ts (the app may not import from there): keep in step.
export const ACTION_CODES = ['quick_review', 'difficult', 'writing_mistakes', 'next_lesson'] as const
export type ActionCode = (typeof ACTION_CODES)[number]

export type InsightSummary = {
  language: ContentLanguage
  studied: LanguageCode
  daysActive: number
  answers: number
  skills: { skill: 'meaning' | 'pinyin' | 'tones'; accuracy: number; answers: number }[]
  weakWords: { hanzi: string; pinyin: string; meaning: string; wrong: number }[]
  writingMistakes: string[]
  course?: { title: string; done: number; total: number; next: string }
  actions: ActionCode[]
}

/** Answers in the last 7 days from which a note is worth writing. */
export const MIN_WEEK_ANSWERS = 10

export type PublishedCourse = { slug: string; course: CourseContent }

/** The Monday (YYYY-MM-DD) of the week containing `now`, in Asia/Ho_Chi_Minh (UTC+7, no DST). Same rule as the server's `weekOf`. */
export function weekOf(now: Date): string {
  const local = new Date(now.getTime() + 7 * 3600_000)
  const sinceMonday = (local.getUTCDay() + 6) % 7
  return new Date(local.getTime() - sinceMonday * 86400_000).toISOString().slice(0, 10)
}

export function buildInsightSummary(input: {
  progress: ProgressData
  courseProgress: CourseProgress
  courses: PublishedCourse[]
  describe: (id: StudyItemId) => { hanzi: string; pinyin: string; meaning: string } | undefined
  language: ContentLanguage
  /** The language being studied: `progress` and `courses` must be of it only. */
  studied?: LanguageCode
  now: Date
}): InsightSummary | null {
  const { progress, language } = input
  const week = getRecentActivity(progress.activity, input.now, 7)
  const answers = week.reduce((n, d) => n + d.answers, 0)
  if (answers < MIN_WEEK_ANSWERS) return null

  const skills = summarizeSkills(progress).flatMap((s) =>
    s.skill !== 'writing' && s.accuracy !== undefined && s.answers >= MIN_SKILL_ANSWERS ? [{ skill: s.skill, accuracy: s.accuracy, answers: s.answers }] : [],
  )
  // The server rejects longer strings, so they are cut here
  const weakWords = getDifficultItems(progress)
    .slice(0, 10)
    .flatMap((item) => {
      const d = input.describe(item.itemId)
      return d ? [{ hanzi: d.hanzi.slice(0, 40), pinyin: d.pinyin.slice(0, 40), meaning: d.meaning.slice(0, 40), wrong: item.timesWrong }] : []
    })
  const writingIds = getWritingMistakeIds(progress)
  const writingMistakes = writingIds.slice(0, 10).map((id) => hanziOfId(id).slice(0, 8))

  const slug = activeCourseSlug(input.courseProgress, input.courses.map((c) => c.slug))
  const active = input.courses.find((c) => c.slug === slug)
  const state = active && withLegacyParts(active.course, input.courseProgress[active.slug], input.courseProgress[HANGUL_PROGRESS])
  const next = active && continueLesson(active.course, state)
  const course = active && next ? { title: pickLocalized(active.course.title, language).slice(0, 120), ...courseProgress(active.course, state), next: pickLocalized(next.title, language).slice(0, 120) } : undefined

  const actions: ActionCode[] = [
    ...(Object.keys(progress.items).length > 0 ? (['quick_review'] as const) : []),
    ...(weakWords.length > 0 ? (['difficult'] as const) : []),
    ...(writingIds.length > 0 ? (['writing_mistakes'] as const) : []),
    ...(next ? (['next_lesson'] as const) : []),
  ]
  if (actions.length === 0) return null

  return { language, studied: input.studied ?? 'zh', daysActive: week.filter((d) => d.answers > 0).length, answers, skills, weakWords, writingMistakes, ...(course && { course }), actions }
}
