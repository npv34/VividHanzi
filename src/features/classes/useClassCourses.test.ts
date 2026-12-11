import { describe, expect, it } from 'vitest'
import type { CourseContent } from '../content/course.ts'
import type { MyClass } from './classesApi.ts'
import { classCourses } from './useClassCourses.ts'

const course = (title: string) => ({ title: { vi: title }, description: { vi: '' }, level: null, chapters: [] }) as CourseContent
const published = [
  { contentId: 'k1', slug: 'one', course: course('One'), retired: false },
  { contentId: 'k2', slug: 'two', course: course('Two'), retired: false },
  { contentId: 'k3', slug: 'old', course: course('Old'), retired: true },
]
const klass = (over: Partial<MyClass>): MyClass => ({ classId: 'c', name: 'A', teacherName: 'T', status: 'member', archived: false, courseIds: [], ...over })

describe('classCourses', () => {
  it('returns the courses of member classes, archived included, in class then added order', () => {
    const result = classCourses([klass({ name: 'A', courseIds: ['k2', 'k1'] }), klass({ name: 'B', archived: true, courseIds: ['k1'] })], published)
    expect(result.map((c) => [c.slug, c.classNames])).toEqual([
      ['two', ['A']],
      ['one', ['A', 'B']],
    ])
  })

  it('ignores invited and requested classes', () => {
    expect(classCourses([klass({ status: 'invited', courseIds: ['k1'] }), klass({ status: 'requested', courseIds: ['k2'] })], published)).toEqual([])
  })

  it('skips retired and unknown courses', () => {
    expect(classCourses([klass({ courseIds: ['k3', 'nope'] })], published)).toEqual([])
  })
})
