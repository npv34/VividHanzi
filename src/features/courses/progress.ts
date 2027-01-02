import { isRecord, readJson, writeJson, type KeyValueStorage } from '../../lib/storage.ts'

export const COURSES_STORAGE_KEY = 'hanzivocab.courses'
/** Version of the saved format, same as in progress/storage.ts. */
const CURRENT_VERSION = 1

export interface LessonDone {
  status: 'done'
  at: string
  score: number
}

export interface CurrentLesson {
  lessonId: string
  step: number
  seed: number
  fingerprint: string
  /** First-try results so far, so a resumed lesson keeps its score. */
  firstTry: { correct: number; graded: number }
  /** Steps answered wrong and not yet redone right, to ask again on resuming. */
  wrong?: number[]
  /** Ids of the old words mixed in (see oldWords.ts), to rebuild the same steps. */
  oldWords?: string[]
  updatedAt: string
}

export interface CourseState {
  lessons: Record<string, LessonDone>
  current?: CurrentLesson
}

/** By course slug. */
export type CourseProgress = Record<string, CourseState>

function isLessonDone(value: unknown): value is LessonDone {
  return (
    isRecord(value) && value.status === 'done' && typeof value.at === 'string' && typeof value.score === 'number'
  )
}

function isCurrent(value: unknown): value is CurrentLesson {
  return (
    isRecord(value) &&
    typeof value.lessonId === 'string' &&
    typeof value.step === 'number' &&
    typeof value.seed === 'number' &&
    typeof value.fingerprint === 'string' &&
    isRecord(value.firstTry) &&
    typeof value.firstTry.correct === 'number' &&
    typeof value.firstTry.graded === 'number' &&
    (value.wrong === undefined || (Array.isArray(value.wrong) && value.wrong.every((n) => Number.isInteger(n) && n >= 0))) &&
    (value.oldWords === undefined || (Array.isArray(value.oldWords) && value.oldWords.every((id) => typeof id === 'string'))) &&
    typeof value.updatedAt === 'string'
  )
}

export function saveCourseProgress(progress: CourseProgress, storage?: KeyValueStorage): boolean {
  return writeJson(COURSES_STORAGE_KEY, { version: CURRENT_VERSION, courses: progress }, storage)
}

/** Loads the course progress. Any part without the expected format is discarded. */
export function loadCourseProgress(storage?: KeyValueStorage): CourseProgress {
  const saved = readJson(COURSES_STORAGE_KEY, storage)
  const progress: CourseProgress = {}
  if (!isRecord(saved) || saved.version !== CURRENT_VERSION || !isRecord(saved.courses)) return progress

  for (const [slug, course] of Object.entries(saved.courses)) {
    if (!isRecord(course)) continue
    const lessons: Record<string, LessonDone> = {}
    if (isRecord(course.lessons)) {
      for (const [id, lesson] of Object.entries(course.lessons)) {
        if (isLessonDone(lesson)) lessons[id] = { status: 'done', at: lesson.at, score: lesson.score }
      }
    }
    const state: CourseState = { lessons }
    if (isCurrent(course.current)) {
      const { lessonId, step, seed, fingerprint, firstTry, wrong, oldWords, updatedAt } = course.current
      state.current = { lessonId, step, seed, fingerprint, firstTry: { correct: firstTry.correct, graded: firstTry.graded }, ...(wrong && { wrong }), ...(oldWords && { oldWords }), updatedAt }
    }
    progress[slug] = state
  }
  return progress
}

function mergeLesson(a: LessonDone, b: LessonDone): LessonDone {
  return { status: 'done', at: a.at >= b.at ? a.at : b.at, score: Math.max(a.score, b.score) }
}

/** Done on either side stays done; the later `at` and higher score win; the later `current` wins. */
export function mergeCourseProgress(a: CourseProgress, b: CourseProgress): CourseProgress {
  const merged: CourseProgress = {}
  for (const slug of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const left = a[slug]
    const right = b[slug]
    const lessons: Record<string, LessonDone> = {}
    for (const id of new Set([...Object.keys(left?.lessons ?? {}), ...Object.keys(right?.lessons ?? {})])) {
      const x = left?.lessons[id]
      const y = right?.lessons[id]
      lessons[id] = x && y ? mergeLesson(x, y) : (x ?? y)!
    }
    const state: CourseState = { lessons }
    const current = !left?.current || (right?.current && right.current.updatedAt > left.current.updatedAt)
      ? right?.current
      : left.current
    if (current) state.current = current
    merged[slug] = state
  }
  return merged
}

function courseOf(progress: CourseProgress, course: string): CourseState {
  return progress[course] ?? { lessons: {} }
}

/** Keeps the first `at` and the best score; drops the saved position if it was for this lesson. */
export function markLessonDone(
  progress: CourseProgress,
  course: string,
  lessonId: string,
  score: number,
  now: Date,
): CourseProgress {
  const state = courseOf(progress, course)
  const previous = state.lessons[lessonId]
  const lessons = {
    ...state.lessons,
    [lessonId]: { status: 'done' as const, at: previous?.at ?? now.toISOString(), score: Math.max(previous?.score ?? 0, score) },
  }
  const next: CourseState = { lessons }
  if (state.current && state.current.lessonId !== lessonId) next.current = state.current
  return { ...progress, [course]: next }
}

export function setCurrent(progress: CourseProgress, course: string, current: CurrentLesson): CourseProgress {
  return { ...progress, [course]: { ...courseOf(progress, course), current } }
}

export function clearCurrent(progress: CourseProgress, course: string): CourseProgress {
  const { lessons } = courseOf(progress, course)
  return { ...progress, [course]: { lessons } }
}

/** Like `markLessonDone` for several lessons; the saved position stays unless it points at one of them. */
export function markLessonsDone(
  progress: CourseProgress,
  course: string,
  lessonIds: string[],
  score: number,
  now: Date,
): CourseProgress {
  const state = courseOf(progress, course)
  const lessons = { ...state.lessons }
  for (const id of lessonIds) {
    const previous = lessons[id]
    lessons[id] = { status: 'done', at: previous?.at ?? now.toISOString(), score: Math.max(previous?.score ?? 0, score) }
  }
  const next: CourseState = { lessons }
  if (state.current && !lessonIds.includes(state.current.lessonId)) next.current = state.current
  return { ...progress, [course]: next }
}

export function startCourse(progress: CourseProgress, course: string): CourseProgress {
  return progress[course] ? progress : { ...progress, [course]: { lessons: {} } }
}
