import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import { renderAdmin } from '../test/renderAdmin.tsx'
import { text } from '../text.ts'
import * as classes from '../classes/classesApi.ts'
import * as api from './learnerStatsApi.ts'

vi.mock('./learnerStatsApi.ts', () => ({ getLessonStats: vi.fn(), getDayStats: vi.fn() }))
vi.mock('../classes/classesApi.ts', async (original) => ({ ...(await original<typeof import('../classes/classesApi.ts')>()), loadCourseContents: vi.fn() }))

const course = {
  title: { vi: 'Nhập môn' },
  description: { vi: '' },
  level: null,
  chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [{ id: 'l1~a', title: { vi: 'Bài 1 · Bài giảng' }, words: [], grammar: [], sentences: [], dialogue: null, questions: [] }] }],
}
const setup = () => renderAdmin('/learner-stats', createFakeSupabase({ session: { userId: 'u1', email: 'gv@example.com' }, role: 'teacher' }))

beforeEach(() => {
  vi.mocked(api.getLessonStats).mockReset().mockResolvedValue([
    { course: 'nhap-mon', lesson: 'l1~a', opens: 10, finishes: 6, exits: 4, devices: 7, avgScore: 0.85 },
    { course: 'da-xoa', lesson: 'x~a', opens: 1, finishes: 0, exits: 0, devices: 1, avgScore: null },
  ])
  vi.mocked(api.getDayStats).mockReset().mockResolvedValue([{ day: '2026-12-22', devices: 5, practice: { listening: 3 } }])
  vi.mocked(classes.loadCourseContents).mockReset().mockResolvedValue(new Map([['nhap-mon', course as never]]))
})

describe('LearnerStatsPage', () => {
  it('shows each lesson by name with its counts, and each day', async () => {
    setup()
    const lesson = (await screen.findByText('Bài 1 · Bài giảng')).closest('tr')!
    expect(within(lesson).getByText('Nhập môn')).toBeInTheDocument()
    expect(within(lesson).getByText('40%')).toBeInTheDocument()
    expect(within(lesson).getByText('85%')).toBeInTheDocument()
    // A course removed since keeps its id
    expect(screen.getByText('x~a')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Luyện nghe' })).toBeInTheDocument()
    expect(api.getLessonStats).toHaveBeenCalledWith(expect.anything(), 30)
  })

  it('says when there is nothing yet, and when it cannot load', async () => {
    vi.mocked(api.getLessonStats).mockResolvedValue([])
    vi.mocked(api.getDayStats).mockResolvedValue([])
    const first = setup()
    expect(await screen.findByText(text.learnerStats.empty)).toBeInTheDocument()
    first.unmount()
    vi.mocked(api.getDayStats).mockRejectedValue(new Error('offline'))
    setup()
    expect(await screen.findByText(text.learnerStats.loadError)).toHaveAttribute('role', 'alert')
  })

  it('is in the menu for teachers', async () => {
    setup()
    expect(await screen.findByRole('link', { name: text.navLearnerStats })).toHaveAttribute('href', '/learner-stats')
  })
})
