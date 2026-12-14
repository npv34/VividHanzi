import { emptyReading } from '../../content/reading.ts'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../../app/AppRoutes.tsx'
import { createFakeFetch, jsonResponse } from '../../../test/fakeFetch.ts'
import { memoryStorage } from '../../../test/memoryStorage.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { createEmptyProgress } from '../../progress/progress.ts'
import { saveProgress } from '../../progress/storage.ts'
import { recordWritingAnswer } from '../../progress/progress.ts'
import { loadSettings } from '../../settings/settings.ts'
import { loadCourseProgress, saveCourseProgress } from '../progress.ts'
import { CourseToday } from './CourseToday.tsx'

const config = { url: 'https://x.supabase.co', publishableKey: 'k' }
const lesson = (id: string) => ({
  id,
  title: { vi: `Bài ${id}` },
  words: [],
  grammar: [],
  sentences: [],
  dialogue: emptyReading(),
  questions: Array.from({ length: 6 }, () => ({ prompt: { vi: 'Hỏi' }, options: [{ vi: 'Đúng' }, { vi: 'Sai' }], answer: 0 })),
})
const course = (title: string, level: number, ids: string[]) => ({
  title: { vi: title },
  description: { vi: 'Mô tả' },
  level,
  chapters: [{ id: `c${level}`, title: { vi: 'Chương' }, lessons: ids.map(lesson) }],
})
const fetchFn = createFakeFetch([
  [
    /select=content_id,kind/,
    jsonResponse([
      { content_id: 'a', kind: 'course', slug: 'hsk2', version: 1 },
      { content_id: 'b', kind: 'course', slug: 'hsk1', version: 1 },
    ]),
  ],
  [
    /select=content_id,data/,
    jsonResponse([
      { content_id: 'a', data: course('Khoá 2', 2, ['m1']) },
      { content_id: 'b', data: course('Khoá 1', 1, ['l1', 'l2']) },
    ]),
  ],
]).fetch

const open = (storage = memoryStorage(), dueCount = 0) =>
  renderWithProviders(
    <>
      <CourseToday dueCount={dueCount} canReview={dueCount > 0} />
      <AppRoutes />
    </>,
    { path: '/nowhere', storage, contentConfig: config, fetchFn },
  )
const done = (...ids: string[]) => ({
  lessons: Object.fromEntries(ids.map((id) => [id, { status: 'done' as const, score: 1, at: '2026-01-01T00:00:00.000Z' }])),
})

describe('CourseToday', () => {
  it('renders nothing while there are no courses', () => {
    renderWithProviders(<CourseToday dueCount={0} canReview={false} />)
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })

  it('day one: beginner starts the lowest-level course at lesson 1', async () => {
    const storage = memoryStorage()
    open(storage)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: "I'm a beginner" }))
    await waitFor(() => expect(loadCourseProgress(storage).hsk1).toBeDefined())
    // landed on lesson 1's list of parts, not inside a part
    expect(await screen.findByRole('link', { name: /^Continue:/ })).toHaveAttribute('href', expect.stringMatching(/^\/courses\/hsk1\/lessons\/l1~/))
    expect(loadCourseProgress(storage).hsk2).toBeUndefined()
  })

  it('day one: links to the placement test of the lowest-level course', async () => {
    open()
    expect(await screen.findByRole('link', { name: 'Placement test' })).toHaveAttribute('href', '/courses/hsk1/placement')
  })

  it('day one: the goal chooser sets the daily goal', async () => {
    const storage = memoryStorage()
    open(storage)
    const button = await screen.findByRole('button', { name: '10 min' })
    expect(screen.getByRole('button', { name: '10 min' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.setup().click(screen.getByRole('button', { name: '15 min' }))
    expect(screen.getByRole('button', { name: '15 min' })).toHaveAttribute('aria-pressed', 'true')
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(loadSettings(storage).dailyGoal).toBe(30)
  })

  it('says finished once every lesson is done', async () => {
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: done('l1~d', 'l1~t', 'l2~d', 'l2~t') }, storage)
    open(storage)
    expect(await screen.findByText("You've finished this course.")).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Courses' }).find((l) => l.getAttribute('href') === '/courses')).toBeDefined()
  })

  // 'l1' is progress saved before lessons were split by type: it still counts, so there is a lesson to continue
  it.each([['l1~d'], ['l1']])('leaves the lesson to continue to ContinueCard (done: %s)', async (id) => {
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: done(id) }, storage)
    open(storage, 3)
    // The review shows while courses load too, then is drawn again once they are in
    await waitFor(() => expect(screen.getByRole('link', { name: 'Review today: 3 words' })).toBeInTheDocument())
    expect(screen.queryByRole('link', { name: /^Continue/ })).not.toBeInTheDocument()
  })

  it('links to the review when words are due', async () => {
    open(memoryStorage(), 3)
    expect(await screen.findByRole('link', { name: 'Review today: 3 words' })).toHaveAttribute('href', '/study/practice?focus=review')
  })

  describe('words written wrong', () => {
    const wrongStorage = (n: number) => {
      const storage = memoryStorage()
      let progress = createEmptyProgress()
      for (const id of (['word:你好', 'word:再见'] as const).slice(0, n)) progress = recordWritingAnswer(progress, id, false, new Date('2026-01-01'))
      saveProgress(progress, storage)
      return storage
    }
    const name = 'Review words written wrong (2)'

    it('links to them with the count', async () => {
      open(wrongStorage(2), 3)
      expect(await screen.findByRole('link', { name })).toHaveAttribute('href', '/study/practice?focus=writing-mistakes')
    })

    it('has no link when there are none', async () => {
      open(memoryStorage(), 3)
      await screen.findByRole('link', { name: 'Review today: 3 words' })
      expect(screen.queryByRole('link', { name: /written wrong/ })).not.toBeInTheDocument()
    })

    it('shows it with a lesson to continue and nothing due', async () => {
      const storage = wrongStorage(2)
      saveCourseProgress({ hsk1: done('l1~d') }, storage)
      open(storage)
      // drawn while courses load, then again once they are in
      await waitFor(() => expect(screen.getByRole('link', { name })).toBeInTheDocument())
      expect(screen.queryByRole('link', { name: /^Continue/ })).not.toBeInTheDocument()
    })
  })
})
