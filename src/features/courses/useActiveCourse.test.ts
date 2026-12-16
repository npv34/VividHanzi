import { describe, expect, it } from 'vitest'
import type { CourseContent } from '../content/course.ts'
import { splitCourse } from './lessonParts.ts'
import { pickActiveCourse, pickCourseAfterIntro } from './useActiveCourse.ts'

const course = (title: string) => ({ title: { vi: title }, description: { vi: '' }, level: 1, chapters: [] }) as CourseContent
const a = { slug: 'a', course: course('A') }
const b = { slug: 'b', course: course('B') }
const started = { b: { lessons: { l1: { status: 'done' as const, at: '2026-12-01T00:00:00.000Z', score: 1 } } } }

describe('pickActiveCourse', () => {
  it('picks the course studied last', () => {
    expect(pickActiveCourse(started, [a, b], [{ ...a, classNames: ['X'] }], true)?.slug).toBe('b')
  })
  it('before any progress, suggests the first class course with its class', () => {
    expect(pickActiveCourse({}, [a, b], [{ ...b, classNames: ['Lớp 1'] }], false)).toEqual({ slug: 'b', course: b.course, classNames: ['Lớp 1'] })
  })
  it('with neither, falls back to the first course only when asked', () => {
    expect(pickActiveCourse({}, [a, b], [], true)?.slug).toBe('a')
    expect(pickActiveCourse({}, [a, b], [], false)).toBeNull()
  })
})

describe('pickCourseAfterIntro', () => {
  const lecture = (id: string) => ({ id, title: { vi: id }, words: [], grammar: [], sentences: [], dialogue: null, questions: [], lecture: [{ type: 'say' as const, text: { vi: 'Một' }, examples: [] }] })
  const make = (slug: string, level: number, flags: { intro?: true; retired?: boolean } = {}) => ({
    slug,
    retired: flags.retired ?? false,
    course: splitCourse({ title: { vi: slug }, description: { vi: '' }, level, ...(flags.intro && { intro: true as const }), chapters: [{ id: `c-${slug}`, title: { vi: 'C' }, lessons: [lecture('l1'), lecture('l2')] }] } as CourseContent),
  })
  const doneAt = (at: string, ...ids: string[]) => ({ lessons: Object.fromEntries(ids.map((id) => [id, { status: 'done' as const, at, score: 1 }])) })
  const intro = make('intro', 1, { intro: true })
  const hsk1 = make('hsk1', 1)
  const hsk2 = make('hsk2', 2)
  const pick = (progress: Parameters<typeof pickCourseAfterIntro>[0], courses: Parameters<typeof pickCourseAfterIntro>[1], classes: Parameters<typeof pickCourseAfterIntro>[2] = []) =>
    pickCourseAfterIntro(progress, courses, classes)?.slug ?? null

  it('prefers the course in progress, then the class course, then the lowest', () => {
    const all = [intro, hsk1, hsk2]
    const onlyIntro = { intro: doneAt('2026-12-01T00:00:00.000Z', 'l1~b', 'l2~b') }
    expect(pick({ ...onlyIntro, hsk2: doneAt('2026-12-02T00:00:00.000Z', 'l1~b') }, all, [hsk1])).toBe('hsk2')
    expect(pick(onlyIntro, all, [hsk2])).toBe('hsk2')
    expect(pick(onlyIntro, all)).toBe('hsk1')
  })
  it('skips the intro, retired courses and finished ones', () => {
    const retired = make('old', 1, { retired: true })
    const progress = { intro: doneAt('2026-12-01T00:00:00.000Z', 'l1~b', 'l2~b'), old: doneAt('2026-12-03T00:00:00.000Z', 'l1~b'), hsk1: doneAt('2026-12-02T00:00:00.000Z', 'l1~b', 'l2~b') }
    expect(pick(progress, [intro, retired, hsk1, hsk2])).toBe('hsk2')
    expect(pick(progress, [intro, hsk1])).toBeNull()
    expect(pick({}, [intro])).toBeNull()
  })
})
