import { describe, expect, it } from 'vitest'
import type { CourseContent, LessonContent } from '../content/course.ts'
import {
  activeCourseSlug,
  continueLesson,
  findGroup,
  firstUndone,
  groupStatus,
  nextPart,
  withLegacyParts,
  placementChunks,
  placementPassedChapters,
  sortCourses,
} from './path.ts'
import type { StudyItemId } from '../dictionary/studyItem.ts'
import { isGroupDone } from './coursePath.ts'
import { splitCourse } from './lessonParts.ts'
import type { CourseState } from './progress.ts'

const IDS = ['v1', 'v2', 'g', 'd', 't', 's']
const lesson = (id: string): LessonContent => ({
  id,
  title: { vi: id },
  words: [],
  grammar: [],
  sentences: [],
  dialogue: null,
  questions: [],
})
const course = (chapters: string[][], level: number | null = null): CourseContent => ({
  title: { vi: 't' },
  description: { vi: '' },
  level,
  chapters: chapters.map((ids, i) => ({ id: `c${i + 1}`, title: { vi: `c${i + 1}` }, lessons: ids.map(lesson) })),
})
const lessonParts = (id: string) => IDS.map((k) => `${id}~${k}`)
const c = course([[...lessonParts('l1'), ...lessonParts('l2')], [...lessonParts('l3'), ...lessonParts('l4')]])
const doneAt = (at = '2026-01-01', score = 80) => ({ status: 'done' as const, at, score })
const state = (...ids: string[]): CourseState => ({ lessons: Object.fromEntries(ids.map((id) => [id, doneAt()])) })
const required = (id: string) => lessonParts(id).filter((p) => !p.endsWith('~s'))
const statuses = (s?: CourseState) => ['l1', 'l2', 'l3', 'l4'].map((id) => groupStatus(c, s, id))

describe('groupStatus', () => {
  it('opens the first lesson without state', () => {
    expect(statuses(undefined)).toEqual(['open', 'locked', 'locked', 'locked'])
  })
  it('is done without the optional speaking part, and opens the next', () => {
    expect(statuses(state(...required('l1')))).toEqual(['done', 'open', 'locked', 'locked'])
  })
  it('stays open and locks the next when a required part is missing', () => {
    expect(statuses(state('l1~v1', 'l1~v2', 'l1~g', 'l1~t'))).toEqual(['open', 'locked', 'locked', 'locked'])
  })
  it('opens lessons before a later done one', () => {
    expect(statuses(state(...required('l3')))).toEqual(['open', 'open', 'done', 'open'])
  })
  it('ignores unknown ids', () => {
    expect(groupStatus(c, undefined, 'zz')).toBe('locked')
  })
})

describe('continueLesson', () => {
  const current = (lessonId: string) => ({ lessonId, step: 0, seed: 1, fingerprint: 'f', firstTry: { correct: 0, graded: 0 }, updatedAt: '2026-01-02' })
  it('starts at the first part', () => {
    expect(continueLesson(c, undefined)?.id).toBe('l1~v1')
  })
  it('uses an unfinished required current part', () => {
    expect(continueLesson(c, { ...state(...required('l1')), current: current('l2~g') })?.id).toBe('l2~g')
  })
  it('skips speaking and unknown or locked current', () => {
    expect(continueLesson(c, { ...state('l1~v1'), current: current('l1~s') })?.id).toBe('l1~v2')
    expect(continueLesson(c, { lessons: {}, current: current('zz') })?.id).toBe('l1~v1')
    expect(continueLesson(c, { lessons: {}, current: current('l3~g') })?.id).toBe('l1~v1')
  })
  it('skips a done current part', () => {
    expect(continueLesson(c, { ...state('l1~v1'), current: current('l1~v1') })?.id).toBe('l1~v2')
  })
  it('returns undefined when all are done', () => {
    expect(continueLesson(c, state(...['l1', 'l2', 'l3', 'l4'].flatMap(required)))).toBeUndefined()
  })
})

describe('a lecture part', () => {
  const current = (lessonId: string) => ({ lessonId, step: 0, seed: 1, fingerprint: 'f', firstTry: { correct: 0, graded: 0 }, updatedAt: '2026-01-02' })
  const lc = course([['l1~l', 'l1~v1', 'l1~t', 'l2~v1', 'l2~t'], ['l3~b']])
  const group = (id: string) => findGroup(lc, id)!
  it('is suggested first to a new learner', () => {
    expect(firstUndone(group('l1'), undefined)?.id).toBe('l1~l')
    expect(continueLesson(lc, undefined)?.id).toBe('l1~l')
  })
  it('is not suggested once any part is done, or current points at another part', () => {
    expect(firstUndone(group('l1'), state('l1~v1'))?.id).toBe('l1~t')
    expect(continueLesson(lc, state('l1~v1'))?.id).toBe('l1~t')
    expect(firstUndone(group('l1'), { lessons: {}, current: current('l1~t') })?.id).toBe('l1~v1')
  })
  it('is resumed while the lesson is not done, even with a part done', () => {
    expect(continueLesson(lc, { ...state('l1~v1'), current: current('l1~l') })?.id).toBe('l1~l')
    expect(firstUndone(group('l1'), { ...state('l1~v1'), current: current('l1~l') })?.id).toBe('l1~l')
    expect(firstUndone(group('l1'), { ...state('l1~v1', 'l1~t'), current: current('l1~l') })).toBeUndefined()
  })
  it('is not resumed once the lesson is done', () => {
    expect(continueLesson(lc, { ...state('l1~v1', 'l1~t'), current: current('l1~l') })?.id).toBe('l2~v1')
  })
  it('never relocks a lesson that was done before the lecture was added', () => {
    expect(isGroupDone(group('l1'), state('l1~v1', 'l1~t'))).toBe(true)
    expect(groupStatus(lc, state('l1~v1', 'l1~t'), 'l2')).toBe('open')
    expect(continueLesson(lc, state('l1~v1', 'l1~t'))?.id).toBe('l2~v1')
  })
  it('counts old-format progress as started', () => {
    expect(firstUndone(group('l1'), state('l1~1'))?.id).toBe('l1~v1')
    expect(continueLesson(lc, state('l1~1'))?.id).toBe('l1~v1')
    for (const id of ['l1~2', 'l1', 'l1~s']) {
      expect(firstUndone(group('l1'), { lessons: {}, current: current(id) })?.id).toBe('l1~v1')
      expect(continueLesson(lc, { lessons: {}, current: current(id) })?.id).toBe('l1~v1')
    }
  })
  it('is followed by the first vocabulary part', () => {
    expect(nextPart(lc, undefined, 'l1~l')).toEqual({ part: expect.objectContaining({ id: 'l1~v1' }) })
  })
  it('as ~b is required: the lesson is not done without it, and the next group follows it', () => {
    expect(isGroupDone(group('l3'), undefined)).toBe(false)
    expect(isGroupDone(group('l3'), state('l3~b'))).toBe(true)
    expect(nextPart(lc, state('l3~b'), 'l3~b')).toBeUndefined()
    expect(nextPart(course([['a~b'], ['b~v1']]), state('a~b'), 'a~b')).toEqual({ group: expect.objectContaining({ id: 'b' }) })
  })
  it('keeps old-style progress working', () => {
    const split = splitCourse({
      ...course([]),
      chapters: [{ id: 'c', title: { vi: 'c' }, lessons: [{ ...lesson('l1'), words: ['word:一', 'word:二'] as StudyItemId[], lecture: [{ type: 'say', text: { vi: 'a' }, examples: [] }] }] }],
    })
    const after = withLegacyParts(split, { lessons: { l1: doneAt() } })
    expect(after?.lessons['l1~v1']).toBeDefined()
    expect(after?.lessons['l1~l']).toBeUndefined()
    expect(groupStatus(split, after, 'l1')).toBe('done')
  })
})

describe('nextPart', () => {
  it('goes to the next unfinished required part of the lesson, wrapping', () => {
    expect(nextPart(c, state('l1~v2'), 'l1~v1')).toEqual({ part: expect.objectContaining({ id: 'l1~g' }) })
    expect(nextPart(c, state('l1~v1', 'l1~g', 'l1~d', 'l1~t'), 'l1~t')).toEqual({ part: expect.objectContaining({ id: 'l1~v2' }) })
  })
  it('goes to the next lesson when this one is done', () => {
    const r = nextPart(c, state(...required('l1')), 'l1~t')
    expect(r).toEqual({ group: expect.objectContaining({ id: 'l2' }) })
  })
  it('stays put while required parts are missing or the lesson has none', () => {
    const only = course([['x~s', 'y~d']])
    expect(nextPart(only, state(), 'x~s')).toBeUndefined()
    expect(nextPart(c, state('l1~v1'), 'l1~v1')).toEqual({ part: expect.objectContaining({ id: 'l1~v2' }) })
  })
  it('ends with the course', () => {
    expect(nextPart(c, state(...required('l4')), 'l4~t')).toBeUndefined()
  })
})

describe('findGroup', () => {
  it('finds by lesson id', () => {
    expect(findGroup(c, 'l2')?.parts).toHaveLength(6)
    expect(findGroup(c, 'zz')).toBeUndefined()
  })
})

describe('withLegacyParts', () => {
  const words = (n: number) => Array.from({ length: n }, (_, i) => `word:${i}` as StudyItemId)
  const legacy = splitCourse({
    title: { vi: 't' },
    description: { vi: '' },
    level: null,
    chapters: [{ id: 'c', title: { vi: 'c' }, lessons: [{ ...lesson('l1'), words: words(20) }, { ...lesson('s'), words: words(4) }] }],
  })
  const old = (entries: Record<string, [number, string]>): CourseState => ({
    lessons: Object.fromEntries(Object.entries(entries).map(([id, [score, at]]) => [id, doneAt(at, score)])),
  })
  it('marks a fully done old lesson done with the lowest score and latest time', () => {
    const before = old({ 'l1~1': [0.9, '2026-01-01'], 'l1~2': [0.8, '2026-01-03'], 'l1~3': [1, '2026-01-02'] })
    const copy = structuredClone(before)
    const after = withLegacyParts(legacy, before)!
    expect(groupStatus(legacy, after, 'l1')).toBe('done')
    expect(after.lessons['l1~v1']).toEqual({ status: 'done', at: '2026-01-03', score: 0.8 })
    expect(after.lessons['l1~s']).toBeUndefined()
    expect(after.lessons['l1~1']).toBeDefined()
    expect(before).toEqual(copy)
  })
  it('ignores a partly done old lesson', () => {
    expect(groupStatus(legacy, withLegacyParts(legacy, old({ 'l1~1': [1, '2026-01-01'] })), 'l1')).toBe('open')
  })
  it('uses the plain id for a short lesson', () => {
    expect(groupStatus(legacy, withLegacyParts(legacy, old({ s: [1, '2026-01-01'] })), 's')).toBe('done')
  })
  it('keeps undefined', () => {
    expect(withLegacyParts(legacy, undefined)).toBeUndefined()
  })
})

describe('sortCourses', () => {
  it('sorts by level with null last', () => {
    const items = [2, null, 1].map((level) => ({ course: course([], level) }))
    expect(sortCourses(items).map((i) => i.course.level)).toEqual([1, 2, null])
  })
})

describe('sortCourses with an intro', () => {
  it('puts the intro first whatever its level', () => {
    const items = [{ course: course([], 1) }, { course: { ...course([], 5), intro: true as const } }, { course: course([], null) }]
    expect(sortCourses(items).map((i) => i.course.level)).toEqual([5, 1, null])
  })
})

describe('activeCourseSlug', () => {
  it('picks the latest activity among the slugs', () => {
    const p = {
      a: { lessons: { x: doneAt('2026-01-05') } },
      b: { lessons: {}, current: { lessonId: 'y', step: 0, seed: 1, fingerprint: 'f', firstTry: { correct: 0, graded: 0 }, updatedAt: '2026-02-01' } },
      z: { lessons: { x: doneAt('2026-03-01') } },
    }
    expect(activeCourseSlug(p, ['a', 'b'])).toBe('b')
    expect(activeCourseSlug({ ...p, a: { lessons: { x: doneAt('2026-04-01') } } }, ['a', 'b'])).toBe('a')
  })
  it('counts an empty state over no state', () => {
    expect(activeCourseSlug({ a: { lessons: {} } }, ['q', 'a'])).toBe('a')
  })
  it('is undefined without state', () => {
    expect(activeCourseSlug({}, ['a'])).toBeUndefined()
  })
})

describe('placementChunks', () => {
  it('splits 15 across 2 chapters', () => {
    const chunks = placementChunks(c)
    expect(chunks.map((k) => k.count)).toEqual([7, 7])
    expect(chunks.map((k) => k.lesson.id)).toEqual(['l1~v1', 'l3~v1'])
    expect(chunks.map((k) => k.chapterIndex)).toEqual([0, 1])
  })
  it('takes 5 chunks of 3 from 6 chapters', () => {
    const six = course(['a', 'b', 'c', 'd', 'e', 'f'].map((x) => [x]))
    expect(placementChunks(six).map((k) => k.count)).toEqual([3, 3, 3, 3, 3])
  })
  it('takes 4 chunks of 3 from 4 chapters', () => {
    const four = course(['a', 'b', 'c', 'd'].map((x) => [x]))
    expect(placementChunks(four).map((k) => k.count)).toEqual([3, 3, 3, 3])
  })
  it('skips chapters without lessons', () => {
    const chunks = placementChunks(course([[], ['a'], ['b']]))
    expect(chunks.map((k) => [k.chapterIndex, k.count])).toEqual([[1, 7], [2, 7]])
  })
})

describe('placementChunks with a lecture', () => {
  it('takes the first part that is not a lecture, and keeps chapter indexes', () => {
    const chunks = placementChunks(course([['a~b'], ['b~l', 'b~v1', 'b~t'], []]))
    expect(chunks.map((k) => [k.chapterIndex, k.lesson.id])).toEqual([[1, 'b~v1']])
  })
})

describe('placementPassedChapters', () => {
  it('counts leading chunks with under 40% wrong', () => {
    expect(placementPassedChapters([{ correct: 7, graded: 7 }, { correct: 4, graded: 7 }])).toBe(1)
    expect(placementPassedChapters([{ correct: 5, graded: 7 }, { correct: 7, graded: 7 }])).toBe(2)
    expect(placementPassedChapters([])).toBe(0)
    expect(placementPassedChapters([{ correct: 0, graded: 0 }, { correct: 7, graded: 7 }])).toBe(0)
  })
})
