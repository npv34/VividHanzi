import { describe, expect, it } from 'vitest'
import type { CourseContent } from '../content/course.ts'
import { courseToFinishFirst } from './courseLock.ts'
import { splitCourse } from './lessonParts.ts'

const lecture = (id: string) => ({ id, title: { vi: id }, words: [], grammar: [], sentences: [], dialogue: null, questions: [], lecture: [{ type: 'say' as const, text: { vi: 'Một' }, examples: [] }] })
const make = (slug: string, requires?: string, retired = false) => ({
  slug,
  retired,
  course: splitCourse({ title: { vi: slug }, description: { vi: '' }, level: 1, ...(requires && { requires }), chapters: [{ id: `c-${slug}`, title: { vi: 'C' }, lessons: [lecture('l1'), lecture('l2')] }] } as CourseContent),
})
const done = (...ids: string[]) => ({ lessons: Object.fromEntries(ids.map((id) => [id, { status: 'done' as const, at: '2026-12-01T00:00:00.000Z', score: 1 }])) })
const one = make('one')
const two = make('two', 'one')
const three = make('three', 'two')
const all = [one, two, three]
const first = (slug: string, courses = all, progress: Parameters<typeof courseToFinishFirst>[2] = {}, classes: string[] = []) =>
  courseToFinishFirst(slug, courses, progress, new Set(classes))?.slug ?? null

describe('courseToFinishFirst', () => {
  it('locks a course until the one before it is finished', () => {
    expect(first('one')).toBeNull()
    expect(first('two')).toBe('one')
    expect(first('two', all, { one: done('l1~b') })).toBe('one')
    expect(first('two', all, { one: done('l1~b', 'l2~b') })).toBeNull()
    expect(first('three', all, { one: done('l1~b', 'l2~b') })).toBe('two')
  })
  it('never locks a course the learner already studies, but an empty entry is not studying', () => {
    expect(first('two', all, { two: done('l1~b') })).toBeNull()
    const current = { lessonId: 'l1~b', step: 1, seed: 1, fingerprint: 'x', firstTry: { correct: 0, graded: 0 }, updatedAt: '2026-12-01T00:00:00.000Z' }
    expect(first('two', all, { two: { lessons: {}, current } })).toBeNull()
    expect(first('two', all, { two: { lessons: {} } })).toBe('one')
  })
  it('opens a course of the learner\'s class', () => {
    expect(first('two', all, {}, ['two'])).toBeNull()
    expect(first('three', all, {}, ['two'])).toBe('two')
  })
  it('opens when the course before it is retired, gone, itself or part of a circle', () => {
    expect(first('two', [make('one', undefined, true), two])).toBeNull()
    expect(first('two', [two])).toBeNull()
    expect(first('x', [make('x', 'x')])).toBeNull()
    const circle = [make('a', 'b'), make('b', 'a'), make('c', 'a')]
    for (const slug of ['a', 'b', 'c']) expect(first(slug, circle)).toBeNull()
    expect(first('nope')).toBeNull()
  })
})
