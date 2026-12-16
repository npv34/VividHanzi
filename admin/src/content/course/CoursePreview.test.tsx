import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import type { CourseContent, LessonContent } from '../../../../src/features/content/course.ts'
import { CoursePreview } from './CoursePreview.tsx'

const lesson = (over: Partial<LessonContent>): LessonContent => ({ id: 'l1', title: { vi: 'Bài' }, words: [], grammar: [], sentences: [], dialogue: null, questions: [], ...over })
const course = (l: LessonContent, over: Partial<CourseContent> = {}): CourseContent => ({ title: { vi: 'K' }, description: { vi: '' }, level: null, chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [l] }], ...over })

it('counts the blocks of a lecture and opens it', async () => {
  const user = userEvent.setup()
  render(<CoursePreview slug="k" content={course(lesson({ lecture: [{ type: 'say', text: { vi: 'Lời giảng' }, examples: [] }, { type: 'say', text: { vi: 'Đoạn hai' }, examples: [] }] }), { intro: true })} />)
  expect(screen.getByText('Khoá nhập môn cho người mới')).toBeInTheDocument()
  expect(screen.getByText(/2 khối bài giảng/)).toBeInTheDocument()
  expect(screen.getByText('Lời giảng')).not.toBeVisible()
  await user.click(screen.getByText('Đọc bài giảng'))
  expect(screen.getByText('Lời giảng')).toBeVisible()
  expect(screen.getByText('Đoạn hai')).toBeVisible()
})

it('says nothing of a lecture for a lesson without one', () => {
  render(<CoursePreview slug="k" content={course(lesson({}))} />)
  expect(screen.queryByText(/bài giảng/)).not.toBeInTheDocument()
  expect(screen.queryByText('Khoá nhập môn cho người mới')).not.toBeInTheDocument()
})
