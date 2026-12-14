import userEvent from '@testing-library/user-event'
import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { CourseContent, LessonContent } from '../../../src/features/content/course.ts'
import { splitCourse } from '../../../src/features/courses/lessonParts.ts'
import { text } from '../text.ts'
import * as api from './classesApi.ts'
import { ClassProgress } from './ClassProgress.tsx'

vi.mock('./classesApi.ts', async (original) => ({
  ...(await original<typeof import('./classesApi.ts')>()),
  getClassProgress: vi.fn(),
  loadCourseContents: vi.fn(),
}))

const lesson = (id: string): LessonContent => ({ id, title: { vi: id }, words: ['w'] as unknown as LessonContent['words'], grammar: [], sentences: [], dialogue: null, questions: [] })
const content = (n: number): CourseContent => ({
  title: { vi: 't' },
  description: { vi: '' },
  level: 1,
  chapters: [{ id: 'c', title: { vi: 'c' }, lessons: Array.from({ length: n }, (_, i) => lesson(`l${i}`)) }],
})
const cc = (slug: string, title = slug, published = true): api.ClassCourse => ({ contentId: slug, slug, title, published, addedAt: 'd' })
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86400000).toISOString()
const member = (email: string, syncedAt: string | null, courses: api.MemberProgress['courses']): api.MemberProgress => ({ userId: email, email, displayName: null, syncedAt, courses, insightText: null, insightWeek: null })
const done = (at: string, ...ids: string[]) => ({ lessons: Object.fromEntries(ids.map((i) => [i, { status: 'done' as const, at, score: 1 }])) })
const client = {} as SupabaseClient

beforeEach(() => {
  vi.mocked(api.getClassProgress).mockReset().mockResolvedValue([])
  vi.mocked(api.loadCourseContents).mockReset().mockResolvedValue(new Map())
})

describe('ClassProgress', () => {
  it('shows the heading and note, and no table call without courses', async () => {
    render(<ClassProgress client={client} classId="c1" courses={[]} />)
    expect(screen.getByRole('heading', { name: text.classes.progress })).toBeInTheDocument()
    expect(screen.getByText(text.classes.progressNote)).toBeInTheDocument()
    expect(await screen.findByText(text.classes.progressNoCourses)).toBeInTheDocument()
    expect(api.getClassProgress).not.toHaveBeenCalled()
  })

  it('shows a message with no members', async () => {
    render(<ClassProgress client={client} classId="c1" courses={[cc('k1')]} />)
    expect(await screen.findByText(text.classes.progressNoMembers)).toBeInTheDocument()
  })

  it('shows a load error inside the section', async () => {
    vi.mocked(api.getClassProgress).mockRejectedValue(new Error('x'))
    render(<ClassProgress client={client} classId="c1" courses={[cc('k1')]} />)
    expect(await screen.findByText(text.classes.progressLoadError)).toBeInTheDocument()
  })

  it('renders columns, cells, order and warnings', async () => {
    vi.mocked(api.loadCourseContents).mockResolvedValue(new Map([['k1', splitCourse(content(24))]]))
    vi.mocked(api.getClassProgress).mockResolvedValue([
      member('new@x.com', null, null),
      member('old@x.com', iso(1), { k1: done(iso(10), 'l0~v1') }),
      member('fresh@x.com', iso(0), { k1: done(new Date(Date.now() + 86400000).toISOString(), 'l0~v1') }),
    ])
    render(<ClassProgress client={client} classId="c1" courses={[cc('k1', 'Khoá Một'), cc('k2', 'Khoá Cũ', false)]} />)
    await screen.findByText('old@x.com')
    const heads = screen.getAllByRole('columnheader').map((h) => h.textContent)
    expect(heads).toEqual([
      text.classes.progressStudent,
      text.classes.progressCourseHeader('Khoá Một', 24),
      'Khoá Cũ',
      text.classes.progressLastLesson,
      text.classes.progressSynced,
      text.classes.progressInsight,
    ])
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual(['new@x.com', 'old@x.com', 'fresh@x.com'])
    expect(within(rows[0]!).getByText(text.classes.progressNeverSynced)).toBeInTheDocument()
    expect(within(rows[0]!).getByText(text.classes.progressNotStarted)).toBeInTheDocument()
    expect(within(rows[1]!).getByText(text.classes.progressLessons(1, 24))).toBeInTheDocument()
    expect(within(rows[1]!).getByRole('progressbar', { name: text.classes.progressLessons(1, 24) })).toBeInTheDocument()
    expect(within(rows[1]!).getByText(text.classes.progressUnpublished)).toBeInTheDocument()
    expect(within(rows[1]!).getByText(text.classes.ago(10))).toBeInTheDocument()
    expect(within(rows[1]!).getByLabelText(text.classes.progressStale)).toBeInTheDocument()
    expect(within(rows[2]!).getByText(text.classes.justNow)).toBeInTheDocument()
    expect(within(rows[2]!).queryByLabelText(text.classes.progressStale)).toBeNull()
  })

  it('refetches only when the course list changes, not its identity', async () => {
    const view = (courses: api.ClassCourse[]) => <ClassProgress client={client} classId="c1" courses={courses} />
    const { rerender } = render(view([cc('k1')]))
    await screen.findByText(text.classes.progressNoMembers)
    rerender(view([cc('k1')]))
    expect(api.getClassProgress).toHaveBeenCalledTimes(1)
    expect(screen.getByText(text.classes.progressNoMembers)).toBeInTheDocument()
    rerender(view([cc('k1'), cc('k2')]))
    await vi.waitFor(() => expect(api.getClassProgress).toHaveBeenCalledTimes(2))
  })

  it('tells same-titled courses apart', async () => {
    vi.mocked(api.getClassProgress).mockResolvedValue([member('m@x.com', null, null)])
    render(<ClassProgress client={client} classId="c1" courses={[cc('a', 'Same'), cc('b', 'Same')]} />)
    await screen.findByText('m@x.com')
    const heads = screen.getAllByRole('columnheader').map((h) => h.textContent)
    expect(heads).toContain('Same · a')
    expect(heads).toContain('Same · b')
  })

  it('shows the first sentence of the AI note, expands to the full text and week, and dashes when none', async () => {
    vi.mocked(api.loadCourseContents).mockResolvedValue(new Map([['k1', splitCourse(content(2))]]))
    vi.mocked(api.getClassProgress).mockResolvedValue([
      { ...member('a@x.com', iso(0), null), insightText: 'Em học đều. Cần ôn thanh điệu.', insightWeek: '2026-12-14' },
      member('b@x.com', iso(0), null),
    ])
    render(<ClassProgress client={client} classId="c1" courses={[cc('k1')]} />)
    await screen.findByText('a@x.com')
    const rows = screen.getAllByRole('row').slice(1)
    expect(within(rows[1]!).getByText('—')).toBeInTheDocument()
    const btn = within(rows[0]!).getByRole('button', { name: /Em học đều/ })
    expect(btn).toHaveAttribute('aria-expanded', 'false')
    expect(within(rows[0]!).queryByText(/Cần ôn thanh điệu/)).toBeNull()
    await userEvent.setup().click(btn)
    expect(btn).toHaveAttribute('aria-expanded', 'true')
    expect(within(rows[0]!).getByText(/Cần ôn thanh điệu/)).toBeInTheDocument()
    expect(within(rows[0]!).getByText(`tuần ${'14/12/2026'}`)).toBeInTheDocument()
  })
})
