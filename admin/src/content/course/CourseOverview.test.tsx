import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CourseContent, LessonContent } from '../../../../src/features/content/course.ts'
import { CourseOverview } from './CourseOverview.tsx'
import type { LessonStatus } from './courseStatus.ts'

const lesson = (id: string, vi: string): LessonContent => ({
  id,
  title: { vi },
  words: [],
  grammar: [],
  sentences: [],
  dialogue: null,
  questions: [],
})
const course = (title: string, chapters: CourseContent['chapters']): CourseContent => ({
  title: { vi: title },
  description: { vi: '' },
  level: 1,
  chapters,
})
const three = course('Khoá một', [
  {
    id: 'c1',
    title: { vi: 'Chương A' },
    lessons: [lesson('l1', 'Một'), lesson('l2', 'Hai')],
  },
  { id: 'c2', title: { vi: 'Chương B' }, lessons: [lesson('l3', 'Ba')] },
])
const review = { lessonId: 'l2', kind: 'x' } as never
const statuses = new Map<string, LessonStatus>([
  ['l1', { errors: 2, reviews: [], state: 'error' }],
  ['l2', { errors: 0, reviews: [review], state: 'review' }],
  ['l3', { errors: 0, reviews: [], state: 'ready' }],
])
const form = (
  <label>
    Tên khoá học (tiếng Việt)
    <input />
  </label>
)
const show = (c: CourseContent, onOpenLesson = vi.fn(), given = c === three ? statuses : new Map()) =>
  render(<CourseOverview course={c} source="" statuses={given} infoForm={form} onOpenLesson={onOpenLesson} />)
const titleBox = () => screen.queryByRole('textbox', { name: 'Tên khoá học (tiếng Việt)' })

describe('CourseOverview', () => {
  it('shows the compact info and opens the form', async () => {
    const user = userEvent.setup()
    show(three)
    expect(titleBox()).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Sửa thông tin' }))
    expect(titleBox()).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Xong' }))
    expect(titleBox()).toBeNull()
  })

  it('opens the form when the course has no Vietnamese title', () => {
    show(course('', []))
    expect(titleBox()).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Xong' })).toBeNull()
  })

  it('counts lessons and filters them', async () => {
    const user = userEvent.setup()
    show(three)
    expect(screen.getByText('3 bài · 2 chương')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Mở bài/ })).toHaveLength(3)
    const errors = screen.getByRole('button', { name: 'Còn lỗi 1' })
    await user.click(errors)
    expect(errors).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('button', { name: /^Mở bài/ })).toHaveLength(1)
    expect(screen.queryByRole('heading', { name: 'Chương B' })).toBeNull()
  })

  it('counts the lecture blocks of a lesson that has some', () => {
    const lectured = { ...lesson('l1', 'Một'), lecture: [{ type: 'say' as const, text: { vi: 'x' }, examples: [] }] }
    show({ ...three, chapters: [{ ...three.chapters[0]!, lessons: [lectured, lesson('l2', 'Hai')] }] }, vi.fn(), statuses)
    expect(screen.getByRole('button', { name: /^Mở bài 1/ })).toHaveTextContent('1 khối bài giảng · 0 từ')
    expect(screen.getByRole('button', { name: /^Mở bài 2/ })).not.toHaveTextContent('bài giảng')
  })

  it('opens a lesson', async () => {
    const user = userEvent.setup()
    const onOpenLesson = vi.fn()
    show(three, onOpenLesson)
    await user.click(screen.getByRole('button', { name: 'Mở bài 2: Hai, 1 cần xem' }))
    expect(onOpenLesson).toHaveBeenCalledWith('l2')
  })

  it('explains an empty course', () => {
    show(course('Khoá', []))
    expect(screen.getByText(/Khoá chưa có chương nào/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Lọc bài' })).toBeNull()
  })

  it('keeps the form open while an untitled course gets its title', async () => {
    const user = userEvent.setup()
    const props = { source: '', statuses: new Map(), infoForm: form, onOpenLesson: vi.fn() }
    const { rerender } = render(<CourseOverview course={course('', [])} {...props} />)
    expect(titleBox()).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Xong' })).toBeNull()
    rerender(<CourseOverview course={course('A', [])} {...props} />)
    expect(titleBox()).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Xong' }))
    expect(titleBox()).toBeNull()
  })

  it('says so when a filter matches no lesson', async () => {
    const user = userEvent.setup()
    const ready = new Map<string, LessonStatus>([['l1', { errors: 0, reviews: [], state: 'ready' }]])
    render(
      <CourseOverview
        course={course('K', [{ id: 'c', title: { vi: 'C' }, lessons: [lesson('l1', 'Một')] }])}
        source=""
        statuses={ready}
        infoForm={form}
        onOpenLesson={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Còn lỗi 0' }))
    expect(screen.getByText('Không có bài nào khớp bộ lọc.')).toBeInTheDocument()
  })
})
