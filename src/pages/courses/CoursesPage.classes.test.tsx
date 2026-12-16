import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MyClass } from '../../features/classes/classesApi.ts'
import { useMyClasses } from '../../features/classes/useMyClasses.ts'
import { ContinueCard } from '../../features/courses/components/ContinueCard.tsx'
import { saveCourseProgress } from '../../features/courses/progress.ts'
import { emptyReading } from '../../features/content/reading.ts'
import { createFakeFetch, jsonResponse } from '../../test/fakeFetch.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { AppRoutes } from '../../app/AppRoutes.tsx'
import { CourseToday } from '../../features/courses/components/CourseToday.tsx'
import { CoursesPage } from './CoursesPage.tsx'

vi.mock('../../features/classes/useMyClasses.ts', () => ({ useMyClasses: vi.fn() }))

const config = { url: 'https://x.supabase.co', publishableKey: 'k' }
const lesson = (id: string) => ({ id, title: { vi: `Bài ${id}` }, words: [], grammar: [], sentences: [], dialogue: emptyReading(), questions: [] })
const course = (title: string, level: number) => ({
  title: { vi: title },
  description: { vi: '' },
  level,
  chapters: [{ id: 'c', title: { vi: 'Chương' }, lessons: [lesson('l1'), lesson('l2')] }],
})
const fetchFn = createFakeFetch([
  [
    /select=content_id,kind/,
    jsonResponse([
      { content_id: 'k1', kind: 'course', slug: 'hsk1', version: 1 },
      { content_id: 'k2', kind: 'course', slug: 'school', version: 1 },
    ]),
  ],
  [
    /select=content_id,data/,
    jsonResponse([
      { content_id: 'k1', data: course('Khoá HSK 1', 1) },
      { content_id: 'k2', data: course('Khoá Trường', 2) },
    ]),
  ],
]).fetch
const member = (name: string, courseIds: string[]): MyClass => ({ classId: name, name, teacherName: 'T', status: 'member', archived: false, courseIds })
const classes = (list: MyClass[], error: 'network' | null = null, loading = false) =>
  vi.mocked(useMyClasses).mockReturnValue({ classes: list, error, loading, reload: vi.fn() })

beforeEach(() => classes([]))

describe('CoursesPage with classes', () => {
  it('puts the class course in the big card, with class names, and does not repeat it', async () => {
    classes([member('Lớp A', ['k2']), member('Lớp B', ['k2'])])
    renderWithProviders(<CoursesPage />, { contentConfig: config, fetchFn })
    expect(await screen.findByRole('heading', { level: 2, name: 'Khoá Trường' })).toBeInTheDocument()
    expect(screen.getByText('Class: Lớp A, Lớp B · HSK 2')).toBeInTheDocument()
    expect(screen.getAllByText('Khoá Trường')).toHaveLength(1)
    // The only class course is the big card, so no class heading; the other course is a compact card
    expect(screen.queryByText('Your class courses')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: /Khoá HSK 1/ })).toBeInTheDocument()
  })

  it('a compact card links as a whole and hides a description that repeats the title', async () => {
    const sameFetch = createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'k1', kind: 'course', slug: 'hsk1', version: 1 }, { content_id: 'k3', kind: 'course', slug: 'two', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'k1', data: course('Khoá HSK 1', 1) }, { content_id: 'k3', data: { ...course('Sơ cấp II', 3), description: { vi: 'Sơ cấp II' } } }])],
    ]).fetch
    renderWithProviders(<CoursesPage />, { contentConfig: config, fetchFn: sameFetch })
    const link = await screen.findByRole('link', { name: 'Sơ cấp II' })
    expect(link).toHaveAttribute('href', '/courses/two')
    expect(link.className).toContain('after:inset-0')
    expect(screen.getAllByText('Sơ cấp II')).toHaveLength(1)
  })

  it('lists the other class courses under their heading', async () => {
    classes([member('Lớp A', ['k2', 'k1'])])
    renderWithProviders(<CoursesPage />, { contentConfig: config, fetchFn })
    expect(await screen.findByText('Your class courses')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: /Khoá HSK 1/ })).toBeInTheDocument()
    expect(screen.queryByText('All courses')).not.toBeInTheDocument()
  })

  it('is unchanged without classes or when loading classes failed', async () => {
    classes([], 'network')
    renderWithProviders(<CoursesPage />, { contentConfig: config, fetchFn })
    expect(await screen.findByText('Khoá Trường')).toBeInTheDocument()
    expect(screen.queryByText('Your class courses')).not.toBeInTheDocument()
    // The other course sits under its own heading below the big card
    expect(screen.getByRole('heading', { level: 2, name: 'All courses' })).toBeInTheDocument()
  })
})

describe('ContinueCard with classes', () => {
  it('suggests the first class course before any progress', async () => {
    classes([member('Lớp A', ['k2'])])
    renderWithProviders(<ContinueCard />, { contentConfig: config, fetchFn })
    expect(await screen.findByText('Course of class Lớp A')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/courses/school/lessons/l1')
  })

  it('keeps the course being studied', async () => {
    classes([member('Lớp A', ['k2'])])
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: { lessons: { 'l1~d': { status: 'done', score: 1, at: '2026-01-01T00:00:00.000Z' } } } }, storage)
    renderWithProviders(<ContinueCard />, { storage, contentConfig: config, fetchFn })
    expect(await screen.findByText(/Continue · Khoá HSK 1/)).toBeInTheDocument()
    expect(screen.queryByText('Course of class Lớp A')).not.toBeInTheDocument()
  })

  it('renders nothing without progress or classes', () => {
    renderWithProviders(<ContinueCard />, { contentConfig: config, fetchFn })
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})

describe('a course that needs another one first', () => {
  const locked = createFakeFetch([
    [/select=content_id,kind/, jsonResponse([{ content_id: 'k1', kind: 'course', slug: 'hsk1', version: 1 }, { content_id: 'k2', kind: 'course', slug: 'school', version: 1 }])],
    [/select=content_id,data/, jsonResponse([{ content_id: 'k1', data: course('Khoá HSK 1', 1) }, { content_id: 'k2', data: { ...course('Khoá Trường', 2), requires: 'hsk1' } }])],
  ]).fetch
  const done = (...ids: string[]) => ({ lessons: Object.fromEntries(ids.map((id) => [id, { status: 'done' as const, score: 1, at: '2026-12-01T00:00:00.000Z' }])) })
  const reason = 'Finish “Khoá HSK 1” to unlock this course.'
  const open = (path: string, storage = memoryStorage()) => renderWithProviders(<AppRoutes />, { path, storage, contentConfig: config, fetchFn: locked })

  it('shows the lock and the way to the first course in the list', async () => {
    renderWithProviders(<CoursesPage />, { contentConfig: config, fetchFn: locked })
    expect(await screen.findByText(reason)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Khoá HSK 1' })).toHaveAttribute('href', '/courses/hsk1')
  })

  it.each(['/courses/school', '/courses/school/lessons/l1', '/courses/school/lessons/l1~d', '/courses/school/placement', '/courses/school/lessons/l1/test'])('is locked at %s too', async (path) => {
    open(path)
    expect(await screen.findByText(reason)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Khoá Trường' })).toBeInTheDocument()
  })

  it('opens once the first course is finished, when already being studied, and for a class', async () => {
    const cases: [Parameters<typeof saveCourseProgress>[0], MyClass[]][] = [
      [{ hsk1: done('l1~d', 'l2~d') }, []],
      [{ school: done('l1~d') }, []],
      [{}, [member('Lớp A', ['k2'])]],
    ]
    for (const [progress, list] of cases) {
      classes(list)
      const storage = memoryStorage()
      saveCourseProgress(progress, storage)
      const { unmount } = open('/courses/school', storage)
      expect(await screen.findByText('Chương')).toBeInTheDocument()
      expect(screen.queryByText(reason)).not.toBeInTheDocument()
      unmount()
    }
  })

  it('waits for the classes instead of showing the lock, and stays open when they cannot load', async () => {
    classes([], null, true)
    const first = open('/courses/school')
    expect(await screen.findByRole('status')).toBeInTheDocument()
    expect(screen.queryByText(reason)).not.toBeInTheDocument()
    first.unmount()
    classes([], 'network')
    open('/courses/school')
    expect(await screen.findByText('Chương')).toBeInTheDocument()
  })

  it('Home does not offer placement for a locked course', async () => {
    const introFirst = createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'k1', kind: 'course', slug: 'nhap-mon', version: 1 }, { content_id: 'k2', kind: 'course', slug: 'school', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'k1', data: { ...course('Nhập môn', 1), intro: true } }, { content_id: 'k2', data: { ...course('Khoá Trường', 2), requires: 'nhap-mon' } }])],
    ]).fetch
    renderWithProviders(<CourseToday dueCount={0} canReview={false} />, { contentConfig: config, fetchFn: introFirst })
    expect(await screen.findByRole('button', { name: /new|beginner/i })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /placement/i })).not.toBeInTheDocument()
  })
})
