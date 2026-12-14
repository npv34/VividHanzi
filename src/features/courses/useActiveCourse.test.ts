import { describe, expect, it } from 'vitest'
import type { CourseContent } from '../content/course.ts'
import { pickActiveCourse } from './useActiveCourse.ts'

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
