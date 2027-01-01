import { seededRandom, shuffle } from '../../lib/random.ts'
import { isRecord, readJson, writeJson, type KeyValueStorage } from '../../lib/storage.ts'
import { fromDateKey, toDateKey, type DateKey } from '../../lib/dates.ts'
import type { LanguageCode } from '../../languages/types.ts'
import type { CourseProgress } from '../courses/progress.ts'
import { getBook } from '../progress/mistakes.ts'
import type { ProgressData } from '../progress/types.ts'

/**
 * The day's quests. What was done comes from the progress already saved; only which quests were
 * drawn is stored, on this device: drawn again later in the day, they could be others.
 */

const QUESTS = ['correct', 'lesson', 'words', 'mistakes', 'writing'] as const
export type QuestId = (typeof QUESTS)[number]
export interface Quest {
  id: QuestId
  done: number
  target: number
}

const QUESTS_A_DAY = 3
const DRAWN_KEY = 'hanzivocab.quests'
const TARGETS = { lesson: 1, words: 10, mistakes: 2, writing: 3 } as const

export interface QuestData {
  /** Of the language being studied, its activity too. */
  progress: ProgressData
  /** The courses of that language. */
  courses: CourseProgress
  dailyGoal: number
  /** There is a lesson part left to do. */
  hasLesson: boolean
}

const isToday = (iso: string | undefined, today: DateKey) => iso !== undefined && toDateKey(new Date(iso)) === today

function doneToday(id: QuestId, { progress, courses }: QuestData, today: DateKey): number {
  switch (id) {
    case 'correct':
      return progress.activity[today]?.correct ?? 0
    case 'lesson':
      return Object.values(courses).flatMap(({ lessons }) => Object.values(lessons)).filter(({ at }) => isToday(at, today)).length
    case 'words':
      return Object.values(progress.items).filter((item) => item && item.timesSeen > 0 && isToday(item.lastReviewedAt, today)).length
    case 'mistakes':
      return Object.values(progress.mistakes).filter(({ rightOn }) => rightOn === today).length
    case 'writing':
      return Object.values(progress.writing).filter((item) => isToday(item?.lastReviewedAt, today)).length
  }
}

/** Can it be done today? */
function isPossible(id: QuestId, { progress, hasLesson }: QuestData): boolean {
  const learned = Object.keys(progress.items).length
  switch (id) {
    case 'correct':
      return true
    case 'lesson':
      return hasLesson
    case 'words':
      return learned >= TARGETS.words
    case 'mistakes':
      // shortcut: counts questions a teacher has since removed from a course; filter as useReviewToday does if courses are edited often
      return getBook(progress.mistakes).length >= TARGETS.mistakes
    case 'writing':
      return learned >= TARGETS.writing
  }
}

/** The same for everyone on the same day, among what can be done. */
export function drawQuests(data: QuestData, now: Date): QuestId[] {
  const day = Math.round(fromDateKey(toDateKey(now)).getTime() / 86_400_000)
  const drawn = shuffle(QUESTS.filter((id) => isPossible(id, data)), seededRandom(day)).slice(0, QUESTS_A_DAY)
  return QUESTS.filter((id) => drawn.includes(id))
}

/** What was drawn today on this device, by language. */
function readDrawn(today: DateKey, storage?: KeyValueStorage): Partial<Record<LanguageCode, QuestId[]>> {
  const saved = readJson(DRAWN_KEY, storage)
  if (!isRecord(saved) || saved.day !== today) return {}
  const ids = (value: unknown) => (Array.isArray(value) ? QUESTS.filter((id) => value.includes(id)) : undefined)
  const zh = ids(saved.zh)
  const ko = ids(saved.ko)
  return { ...(zh && { zh }), ...(ko && { ko }) }
}

export function getQuests(data: QuestData, code: LanguageCode, now: Date, storage?: KeyValueStorage): Quest[] {
  const ids = readDrawn(toDateKey(now), storage)[code] ?? drawQuests(data, now)
  return ids.map((id) => {
    const target = id === 'correct' ? Math.max(5, Math.round((data.dailyGoal * 0.75) / 5) * 5) : TARGETS[id]
    return { id, target, done: Math.min(target, doneToday(id, data, toDateKey(now))) }
  })
}

/** Keeps the day's draw. */
export function keepQuests(ids: readonly QuestId[], code: LanguageCode, now: Date, storage?: KeyValueStorage): void {
  const day = toDateKey(now)
  const drawn = readDrawn(day, storage)
  if (!drawn[code]) writeJson(DRAWN_KEY, { ...drawn, day, [code]: ids }, storage)
}
