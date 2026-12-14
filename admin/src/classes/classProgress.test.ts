import { describe, expect, it } from 'vitest'
import type { CourseContent, LessonContent } from '../../../src/features/content/course.ts'
import { splitCourse } from '../../../src/features/courses/lessonParts.ts'
import type { CourseProgress } from '../../../src/features/courses/progress.ts'
import type { ClassCourse, MemberProgress } from './classesApi.ts'
import { buildProgressRows, daysBetween } from './classProgress.ts'

const lesson = (id: string, n = 0): LessonContent => ({ id, title: { vi: id }, words: Array.from({ length: n }, (_, i) => `w${i}`) as LessonContent['words'], grammar: [], sentences: [], dialogue: null, questions: [] })
const course: CourseContent = {
  title: { vi: 't' },
  description: { vi: '' },
  level: 1,
  chapters: [{ id: 'c', title: { vi: 'c' }, lessons: [lesson('l1', 9), lesson('l2', 1)] }],
}
const split = splitCourse(course)
const now = new Date('2026-12-14T12:00:00')
const cc = (slug: string, published = true): ClassCourse => ({ contentId: slug, slug, title: slug, published, addedAt: 'd' })
const contents = new Map([['k1', split]])
const done = (at: string, ...ids: string[]) => ({ lessons: Object.fromEntries(ids.map((i) => [i, { status: 'done' as const, at, score: 1 }])) })
const member = (email: string, courses: CourseProgress | null, syncedAt: string | null = courses ? 's' : null): MemberProgress => ({
  userId: email,
  email,
  displayName: null,
  insightText: null,
  insightWeek: null,
  syncedAt,
  courses,
})
const one = (courses: CourseProgress | null, cs = [cc('k1')]) => buildProgressRows([member('a', courses)], cs, contents, now)[0]!
const daysAgo = (n: number) => new Date(now.getTime() - n * 86400000).toISOString()

describe('buildProgressRows', () => {
  it('counts done/total like courseProgress', () => {
    expect(one({ k1: done('2026-12-13T10:00:00Z', 'l1~v1', 'l1~v2', 'l1~t') }).cells).toEqual([{ slug: 'k1', done: 1, total: 2 }])
  })
  it('counts legacy <id>~1 progress as done', () => {
    expect(one({ k1: done('2026-12-13T10:00:00Z', 'l1~1', 'l1~2') }).cells).toEqual([{ slug: 'k1', done: 1, total: 2 }])
  })
  it('ignores a non-class course', () => {
    const row = one({ other: done('2026-12-13T10:00:00Z', 'l1~v1', 'l1~v2', 'l1~t') })
    expect(row.cells).toEqual([{ slug: 'k1', done: 0, total: 2 }])
    expect(row.lastLessonAt).toBeNull()
    expect(row.notStarted).toBe(true)
  })
  it('an unpublished course gives unpublished and still sets lastLessonAt', () => {
    const row = one({ k2: done('2026-12-13T10:00:00.000Z', 'x') }, [cc('k2', false)])
    expect(row.cells).toEqual([{ slug: 'k2', unpublished: true }])
    expect(row.lastLessonAt).toBe('2026-12-13T10:00:00.000Z')
  })
  it('a published course without content counts as unpublished', () => {
    expect(one(null, [cc('k9')]).cells).toEqual([{ slug: 'k9', unpublished: true }])
  })
  it('stale at exactly 7 days, not at 6', () => {
    expect(one({ k1: done(daysAgo(7), 'l1~v1', 'l1~v2', 'l1~t') }).stale).toBe(true)
    expect(one({ k1: done(daysAgo(6), 'l1~v1', 'l1~v2', 'l1~t') }).stale).toBe(false)
  })
  it('clamps a future at', () => {
    const row = one({ k1: done('2030-01-01T00:00:00Z', 'l1~v1', 'l1~v2', 'l1~t') })
    expect(row.lastLessonAt).toBe(now.toISOString())
    expect(row.stale).toBe(false)
  })
  it('current.updatedAt alone leaves notStarted', () => {
    const current = { lessonId: 'l1', step: 0, seed: 1, fingerprint: 'f', firstTry: { correct: 0, graded: 0 }, updatedAt: daysAgo(1) }
    expect(one({ k1: { lessons: {}, current } }).notStarted).toBe(true)
  })
  it('sorts never-synced, not started, oldest, newest, ties by email', () => {
    const rows = buildProgressRows(
      [
        member('e', { k1: done(daysAgo(1), 'l1~v1', 'l1~v2', 'l1~t') }),
        member('d', { k1: done(daysAgo(3), 'l1~v1', 'l1~v2', 'l1~t') }),
        member('c', {}),
        member('b', null),
        member('a', { k1: done(daysAgo(3), 'l1~v1', 'l1~v2', 'l1~t') }),
        member('a0', null),
      ],
      [cc('k1')],
      contents,
      now,
    )
    expect(rows.map((r) => r.email)).toEqual(['a0', 'b', 'c', 'a', 'd', 'e'])
  })
})

describe('daysBetween', () => {
  it('counts calendar days and is never negative', () => {
    expect(daysBetween(new Date('2026-12-13T23:59:00').toISOString(), now)).toBe(1)
    expect(daysBetween('2027-01-01T00:00:00Z', now)).toBe(0)
  })
})
