import type { CourseContent, LessonContent } from '../content/course.ts'
import { groupParts, isGroupDone, requiredParts, type LessonGroup } from './coursePath.ts'
import { isRequiredPart, lessonIdOf, PART_SIZE, partKind } from './lessonParts.ts'
import type { CourseProgress, CourseState, LessonDone } from './progress.ts'

export type LessonStatus = 'done' | 'open' | 'locked'

export const PLACEMENT_QUESTIONS = 15
export const PLACEMENT_MIN_PER_CHAPTER = 3
export const PLACEMENT_MAX_WRONG = 0.4

/** Any finished or half-played part counts: whole lessons alone would read Start halfway through lesson 1. */
export const isStarted = (state: CourseState | undefined): boolean => Object.keys(state?.lessons ?? {}).length > 0 || state?.current !== undefined

export function courseLessons(course: CourseContent): LessonContent[] {
  return course.chapters.flatMap((chapter) => chapter.lessons)
}

export const groupsOf = (course: CourseContent) => course.chapters.flatMap(groupParts)

export const findGroup = (course: CourseContent, groupId: string): LessonGroup | undefined =>
  groupsOf(course).find((g) => g.id === groupId)

/** Open when first, after a done lesson, or before a later done one (placement can skip ahead). */
export function groupStatus(course: CourseContent, state: CourseState | undefined, groupId: string): LessonStatus {
  const groups = groupsOf(course)
  const index = groups.findIndex((g) => g.id === groupId)
  if (index < 0) return 'locked'
  const isDone = (g: LessonGroup | undefined) => g !== undefined && isGroupDone(g, state)
  if (isDone(groups[index])) return 'done'
  return index === 0 || isDone(groups[index - 1]) || groups.slice(index + 1).some(isDone) ? 'open' : 'locked'
}

/**
 * The optional lecture leads a fresh start: no saved id of the lesson (old-format ones too) is done or current.
 * It is also kept while it is the current part and the lesson is not done.
 */
export function firstUndone(group: LessonGroup, state: CourseState | undefined): LessonContent | undefined {
  const lecture = group.parts.find((p) => partKind(p.id) === 'lecture' && !isRequiredPart(p.id))
  if (lecture && state?.lessons[lecture.id] === undefined) {
    const inLesson = (id: string | undefined) => id !== undefined && lessonIdOf(id) === group.id
    const resuming = state?.current?.lessonId === lecture.id && !isGroupDone(group, state)
    const started = Object.keys(state?.lessons ?? {}).some(inLesson) || (inLesson(state?.current?.lessonId) && state?.current?.lessonId !== lecture.id)
    if (resuming || !started) return lecture
  }
  return requiredParts(group).find((p) => state?.lessons[p.id] === undefined)
}

export function continueLesson(course: CourseContent, state: CourseState | undefined): LessonContent | undefined {
  const groups = groupsOf(course)
  const saved = groups.flatMap((g) => g.parts).find((p) => p.id === state?.current?.lessonId)
  const status = saved && groupStatus(course, state, lessonIdOf(saved.id))
  // A half-played `~l` is optional, so it resumes only while its lesson is not done
  if (saved && state?.lessons[saved.id] === undefined && (isRequiredPart(saved.id) ? status !== 'locked' : partKind(saved.id) === 'lecture' && status === 'open')) {
    return saved
  }
  const open = groups.find((g) => groupStatus(course, state, g.id) === 'open')
  return open && firstUndone(open, state)
}

/** The next unfinished required part of the same lesson (wrapping), else the next lesson once this one is done. */
export function nextPart(
  course: CourseContent,
  state: CourseState | undefined,
  partId: string,
): { part: LessonContent } | { group: LessonGroup } | undefined {
  const groups = groupsOf(course)
  const index = groups.findIndex((g) => g.id === lessonIdOf(partId))
  const group = groups[index]
  if (!group) return undefined
  const at = group.parts.findIndex((p) => p.id === partId)
  const part = [...group.parts.slice(at + 1), ...group.parts.slice(0, at)].find(
    (p) => isRequiredPart(p.id) && state?.lessons[p.id] === undefined,
  )
  if (part) return { part }
  const after = groups[index + 1]
  return after && isGroupDone(group, state) ? { group: after } : undefined
}

/**
 * Progress saved before lessons were split by type: `<id>~1..n` (or `<id>` for a short lesson).
 * A lesson whose old ids are all done gets every required part done, with the lowest score and latest time.
 * Letters practised in the alphabet page (`alphabet`) count as practised here.
 * The old ids stay, so a sync with an older device still merges.
 */
export function withLegacyParts(course: CourseContent, state: CourseState | undefined, alphabet?: CourseState): CourseState | undefined {
  if (!state) return state
  const lessons = { ...state.lessons }
  for (const part of courseLessons(course)) {
    const practised = part.hangul !== undefined && alphabet?.lessons[part.hangul]
    if (practised) lessons[part.id] ??= practised
  }
  for (const group of groupsOf(course)) {
    const words = group.parts.filter((p) => partKind(p.id) === 'vocab').reduce((n, p) => n + p.words.length, 0)
    const oldIds = words > PART_SIZE ? Array.from({ length: Math.ceil(words / PART_SIZE) }, (_, k) => `${group.id}~${k + 1}`) : [group.id]
    const old = oldIds.map((id) => state.lessons[id])
    if (old.some((d) => d === undefined)) continue
    const done = old as LessonDone[]
    const score = Math.min(...done.map((d) => d.score))
    const at = done.map((d) => d.at).reduce((a, b) => (a > b ? a : b))
    for (const p of requiredParts(group)) lessons[p.id] ??= { status: 'done', at, score }
  }
  return { ...state, lessons }
}

/** Intro first, then by level ascending, no level last; `sort` is stable so ties keep their order. */
export function sortCourses<T extends { course: CourseContent }>(courses: T[]): T[] {
  const rank = (item: T) => (item.course.intro ? -Infinity : (item.course.level ?? Infinity))
  return [...courses].sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) < rank(b) ? -1 : 1))
}

/** The slug among `slugs` with the latest activity. A state with no activity still beats no state. */
export function activeCourseSlug(progress: CourseProgress, slugs: string[]): string | undefined {
  let best: string | undefined
  let bestAt = ''
  for (const slug of slugs) {
    const state = progress[slug]
    if (!state) continue
    const at = [state.current?.updatedAt ?? '', ...Object.values(state.lessons).map((lesson) => lesson.at)].reduce((a, b) => (a > b ? a : b))
    if (best === undefined || at > bestAt) {
      best = slug
      bestAt = at
    }
  }
  return best
}

export function placementChunks(course: CourseContent): { chapterIndex: number; lesson: LessonContent; count: number }[] {
  // A lecture holds no question, so a chapter's first other part is used; a chapter with only lectures asks nothing
  const withLessons = course.chapters.flatMap((chapter, chapterIndex) => {
    const lesson = chapter.lessons.find((l) => partKind(l.id) !== 'lecture')
    return lesson ? [{ chapterIndex, lesson }] : []
  })
  const count = Math.max(PLACEMENT_MIN_PER_CHAPTER, Math.floor(PLACEMENT_QUESTIONS / withLessons.length))
  const chunks: { chapterIndex: number; lesson: LessonContent; count: number }[] = []
  for (const chunk of withLessons) {
    if (chunks.length > 0 && (chunks.length + 1) * count > PLACEMENT_QUESTIONS) break
    chunks.push({ ...chunk, count })
  }
  return chunks
}

export function placementPassedChapters(results: { correct: number; graded: number }[]): number {
  let passed = 0
  for (const { correct, graded } of results) {
    if (graded === 0 || (graded - correct) / graded >= PLACEMENT_MAX_WRONG) break
    passed++
  }
  return passed
}
