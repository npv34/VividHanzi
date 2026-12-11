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
const classes = (list: MyClass[], error: 'network' | null = null) =>
  vi.mocked(useMyClasses).mockReturnValue({ classes: list, error, reload: vi.fn() })

beforeEach(() => classes([]))

describe('CoursesPage with classes', () => {
  it('shows class courses first, with class names, and does not repeat them', async () => {
    classes([member('Lớp A', ['k2']), member('Lớp B', ['k2'])])
    renderWithProviders(<CoursesPage />, { contentConfig: config, fetchFn })
    expect(await screen.findByText('Your class courses')).toBeInTheDocument()
    expect(screen.getByText('Class: Lớp A, Lớp B')).toBeInTheDocument()
    expect(screen.getByText('All courses')).toBeInTheDocument()
    expect(screen.getAllByText('Khoá Trường')).toHaveLength(1)
    expect(screen.getByText('Khoá HSK 1')).toBeInTheDocument()
  })

  it('is unchanged without classes or when loading classes failed', async () => {
    classes([], 'network')
    renderWithProviders(<CoursesPage />, { contentConfig: config, fetchFn })
    expect(await screen.findByText('Khoá Trường')).toBeInTheDocument()
    expect(screen.queryByText('Your class courses')).not.toBeInTheDocument()
    expect(screen.queryByText('All courses')).not.toBeInTheDocument()
  })
})

describe('ContinueCard with classes', () => {
  it('suggests the first class course before any progress', async () => {
    classes([member('Lớp A', ['k2'])])
    renderWithProviders(<ContinueCard />, { contentConfig: config, fetchFn })
    expect(await screen.findByText('Course of class Lớp A')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/courses/school/lessons/l1~d')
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
