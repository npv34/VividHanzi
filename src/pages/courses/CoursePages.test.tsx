import { emptyReading } from '../../features/content/reading.ts'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../app/AppRoutes.tsx'
import { createMemoryCache } from '../../features/dictionary/runtime/dictionaryCache.ts'
import { loadCourseProgress, saveCourseProgress } from '../../features/courses/progress.ts'
import { loadProgress } from '../../features/progress/storage.ts'
import { createFakeFetch, jsonResponse } from '../../test/fakeFetch.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'

const config = { url: 'https://x.supabase.co', publishableKey: 'k' }
/** Comprehension questions only: no dictionary needed, the right answer is always "Đúng". */
const lesson = (id: string) => ({
  id,
  title: { vi: `Bài ${id}` },
  words: [],
  grammar: [],
  sentences: [],
  dialogue: emptyReading(),
  questions: Array.from({ length: 6 }, () => ({ prompt: { vi: 'Hỏi' }, options: [{ vi: 'Đúng' }, { vi: 'Sai' }], answer: 0 })),
})
const course = {
  title: { vi: 'Khoá HSK 1' },
  description: { vi: 'Mô tả khoá' },
  level: 1,
  chapters: [
    { id: 'c1', title: { vi: 'Chương một' }, lessons: [lesson('l1'), lesson('l2')] },
    { id: 'c2', title: { vi: 'Chương hai' }, lessons: [lesson('l3'), lesson('l4')] },
  ],
}
/** The required parts of a lesson of the fixture below: its text and its review. */
const req = (...ids: string[]) => ids.flatMap((id) => [`${id}~d`, `${id}~t`])
const doneAt = '2026-01-01T00:00:00.000Z'
const doneState = (...ids: string[]) => ({ lessons: Object.fromEntries(ids.map((id) => [id, { status: 'done' as const, score: 1, at: doneAt }])) })
const publishedFetch = createFakeFetch([
  [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'hsk1', version: 1 }])],
  [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: course }])],
]).fetch

const open = (path: string, storage = memoryStorage(), fetchFn = publishedFetch) =>
  renderWithProviders(<AppRoutes />, { path, storage, contentConfig: config, fetchFn })

type User = ReturnType<typeof userEvent.setup>
/** Answers every question of a quiz; `wrong` answers all wrong. Stops when `done` shows. */
async function answer(user: User, done: () => boolean, wrong = false) {
  while (!done()) {
    const button = await waitFor(() => {
      if (done()) return null
      // Pick, then Check, then Continue
      const check = screen.queryByRole<HTMLButtonElement>('button', { name: 'Check' })
      const b =
        screen.queryByRole('button', { name: 'Start' }) ??
        screen.queryByRole('button', { name: 'Continue' }) ??
        (check && !check.disabled ? check : null) ??
        screen.queryByRole('button', { name: wrong ? 'Sai' : 'Đúng' })
      if (!b) throw new Error('waiting')
      return b
    })
    if (!button) return
    await user.click(button)
  }
}

describe('Courses list', () => {
  it('lists the course with level and progress', async () => {
    open('/courses')
    expect(await screen.findByText('Khoá HSK 1')).toBeInTheDocument()
    expect(screen.getByText('HSK 1')).toBeInTheDocument()
    expect(screen.getByText('0/4 lessons')).toBeInTheDocument()
  })

  it('big card before any progress: lesson 1, Start, and up next lessons 2 and 3 locked but open as links', async () => {
    open('/courses')
    expect(await screen.findByText('Lesson 1 · Bài l1')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start: Bài l1' })).toHaveAttribute('href', '/courses/hsk1/lessons/l1~d')
    expect(screen.getByRole('link', { name: 'Lesson 1 · Bài l1' })).toHaveAttribute('href', '/courses/hsk1/lessons/l1')
    expect(screen.getByText('Up next')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Lesson 2 · Bài l2.*Locked/ })).toHaveAttribute('href', '/courses/hsk1/lessons/l2')
    expect(screen.getByRole('link', { name: /Lesson 3 · Bài l3.*Locked/ })).toBeInTheDocument()
    expect(screen.queryByText(/Lesson 4/)).not.toBeInTheDocument()
  })

  it('big card mid-course: Continue with the part, the description is shown when it differs from the title', async () => {
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: doneState(...req('l1')) }, storage)
    open('/courses', storage)
    expect(await screen.findByText('Lesson 2 · Bài l2')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Continue: / })).toHaveAttribute('href', '/courses/hsk1/lessons/l2~d')
    expect(screen.getByText('1/4 lessons')).toBeInTheDocument()
  })

  it('after placement, the lessons up next read done, not locked', async () => {
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: doneState(...req('l2', 'l3')) }, storage)
    open('/courses', storage)
    expect(await screen.findByText('Lesson 1 · Bài l1')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Lesson 2 · Bài l2.*Done/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Lesson 3 · Bài l3.*Done/ })).toBeInTheDocument()
  })

  it('on the last lesson there is no up next; a finished course offers a review', async () => {
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: doneState(...req('l1', 'l2', 'l3')) }, storage)
    const first = open('/courses', storage)
    expect(await screen.findByText('Lesson 4 · Bài l4')).toBeInTheDocument()
    expect(screen.queryByText('Up next')).not.toBeInTheDocument()
    first.unmount()
    saveCourseProgress({ hsk1: doneState(...req('l1', 'l2', 'l3', 'l4')) }, storage)
    open('/courses', storage)
    expect(await screen.findByRole('link', { name: 'Review the course' })).toHaveAttribute('href', '/courses/hsk1')
  })

  it('a lesson started but not finished reads Continue, not Start', async () => {
    const words = Array.from('一二三四五六七八九十百千万亿甲乙丙', (h) => `word:${h}`)
    const parted = { ...course, chapters: [{ id: 'c1', title: { vi: 'Chương một' }, lessons: [{ ...lesson('p'), words }, lesson('q')] }] }
    const fetchFn = createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'hsk1', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: parted }])],
    ]).fetch
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: doneState('p~v1') }, storage)
    open('/courses', storage, fetchFn)
    expect(await screen.findByRole('link', { name: /^Continue: / })).toHaveAttribute('href', '/courses/hsk1/lessons/p~v2')
    expect(screen.queryByRole('link', { name: /^Start: / })).not.toBeInTheDocument()
  })

  it('other courses sit under an All courses heading, below the big card', async () => {
    const two = createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'hsk1', version: 1 }, { content_id: 'c2', kind: 'course', slug: 'two', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: course }, { content_id: 'c2', data: { ...course, title: { vi: 'Khoá hai' } } }])],
    ]).fetch
    open('/courses', memoryStorage(), two)
    expect(await screen.findByRole('heading', { level: 2, name: 'All courses' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: /Khoá hai/ })).toBeInTheDocument()
  })

  it('shows loading while the content is still syncing', () => {
    open('/courses', memoryStorage(), (() => new Promise(() => {})) as unknown as typeof fetch)
    expect(screen.getByRole('status')).toHaveTextContent('Loading courses…')
  })
})

describe('Retired course', () => {
  it('is not listed but still opens by URL', async () => {
    const cache = createMemoryCache()
    await cache.set({
      key: 'content:manifest',
      data: [{ contentId: 'c1', kind: 'course', slug: 'hsk1', version: 1, data: course, retired: true }],
      fetchedAt: 1,
      source: 'vividhanzi-content-v1',
    })
    const empty = createFakeFetch([[/select=content_id,kind/, jsonResponse([])]]).fetch
    const list = renderWithProviders(<AppRoutes />, { path: '/courses', contentConfig: config, cache, fetchFn: empty })
    expect(await screen.findByText('No courses yet.')).toBeInTheDocument()
    expect(screen.queryByText('Khoá HSK 1')).not.toBeInTheDocument()
    list.unmount()
    renderWithProviders(<AppRoutes />, { path: '/courses/hsk1', contentConfig: config, cache, fetchFn: empty })
    expect(await screen.findByRole('link', { name: 'Start' })).toBeInTheDocument()
  })
})

describe('Course page', () => {
  it('shows the daily goal under the course progress, even with no streak', async () => {
    open('/courses/hsk1')
    expect(await screen.findByRole('progressbar', { name: 'Daily goal: 0 of 20 answers' })).toBeInTheDocument()
    expect(screen.queryByText(/^\d+ days?$/)).not.toBeInTheDocument()
  })

  it('l1 is current, the rest locked, Continue goes to l1, placement offered', async () => {
    open('/courses/hsk1')
    expect(await screen.findByRole('link', { name: /Bài l1/ })).toHaveAttribute('href', '/courses/hsk1/lessons/l1')
    expect(screen.getByRole('link', { name: /Bài l2.*Locked/ })).toHaveAttribute('href', '/courses/hsk1/lessons/l2')
    expect(screen.getAllByText('Locked')).toHaveLength(3)
    expect(screen.getByRole('link', { name: 'Start' })).toHaveAttribute('href', '/courses/hsk1/lessons/l1~d')
    expect(screen.getByRole('link', { name: 'Placement test' })).toHaveAttribute('href', '/courses/hsk1/placement')
    expect(screen.getByRole('progressbar', { name: 'Course progress' })).toHaveAttribute('aria-valuenow', '0')
    expect(screen.getByText('0/4 lessons')).toBeInTheDocument()
    expect(screen.getByText('HSK 1 · 4 lessons · 2 chapters')).toBeInTheDocument()
  })

  it('sets the tab title and shows the description', async () => {
    open('/courses/hsk1')
    await screen.findByRole('link', { name: /Bài l1/ })
    expect(screen.getByText('Mô tả khoá')).toBeInTheDocument()
    await waitFor(() => expect(document.title).toBe('Khoá HSK 1 · Bút Son'))
  })

  it('leaves out HSK when the course has no level', async () => {
    const noLevel = { ...course, level: null }
    open('/courses/hsk1', memoryStorage(), createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'hsk1', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: noLevel }])],
    ]).fetch)
    expect(await screen.findByText('4 lessons · 2 chapters')).toBeInTheDocument()
  })

  it('done, current and locked nodes; no placement once there is progress', async () => {
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: doneState(...req('l1')) }, storage)
    open('/courses/hsk1', storage)
    expect(await screen.findByRole('link', { name: /Bài l1/ })).toHaveTextContent('Done')
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/courses/hsk1/lessons/l2~d')
    expect(screen.getAllByText('Locked')).toHaveLength(2)
    expect(screen.getByText('1/4 lessons')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Placement test' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Test out' })).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Test out' })).toHaveAttribute('href', '/courses/hsk1/lessons/l2/test')
  })

  it('marks where you are, counts lessons per chapter and folds a finished chapter before the current one', async () => {
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: doneState(...req('l1', 'l2')) }, storage)
    const { container } = open('/courses/hsk1', storage)
    expect(await screen.findByText('You are here')).toBeInTheDocument()
    expect(screen.getByText('2/2 lessons')).toBeInTheDocument()
    expect(screen.getByText('0/2 lessons')).toBeInTheDocument()
    const folded = container.querySelector('details')
    expect(folded).not.toBeNull()
    expect(folded).not.toHaveAttribute('open')
    expect(folded).toHaveTextContent('Show finished lessons')
    expect(screen.getAllByRole('link', { name: 'Continue' })).toHaveLength(1)
  })

  it('keeps the current chapter and the next one open, and folds the later ones', async () => {
    const chapter = (id: string, ...lessons: string[]) => ({ id, title: { vi: `Chương ${id}` }, lessons: lessons.map(lesson) })
    const long = { ...course, chapters: [chapter('a', 'l1'), chapter('b', 'l2'), chapter('c', 'l3', 'l4'), chapter('d', 'l5')] }
    const { container } = open('/courses/hsk1', memoryStorage(), createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'hsk1', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: long }])],
    ]).fetch)
    expect(await screen.findByText('You are here')).toBeInTheDocument()
    expect([...container.querySelectorAll('summary')].map((e) => e.textContent)).toEqual(['Show the 2 lessons', 'Show the lesson'])
    expect(container.querySelector('details[open]')).toBeNull()
  })

  it('a line that is not read out joins the nodes of each chapter', async () => {
    open('/courses/hsk1')
    await screen.findByText('You are here')
    // Two chapters of two lessons: one line in each, none after the last lesson
    const lines = screen.getAllByTestId('path-line')
    expect(lines).toHaveLength(2)
    lines.forEach((line) => expect(line).toHaveAttribute('aria-hidden', 'true'))
  })

  it('the heading of a chapter shows where the chapter stands', async () => {
    const chapters = ['l1', 'l2', 'l3'].map((id) => ({ id: `c-${id}`, title: { vi: `Chương ${id}` }, lessons: [lesson(id)] }))
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: doneState(...req('l1')) }, storage)
    open('/courses/hsk1', storage, createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'hsk1', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: { ...course, chapters } }])],
    ]).fetch)
    expect(await screen.findByRole('heading', { name: /Chương l1/ })).toHaveClass('bg-success')
    expect(screen.getByRole('heading', { name: /Chương l2/ })).toHaveClass('bg-accent')
    const later = screen.getByRole('heading', { name: /Chương l3/ })
    expect(later).not.toHaveClass('bg-success')
    expect(later).not.toHaveClass('bg-accent')
  })

  it('a finished course folds no chapter', async () => {
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: doneState(...req('l1', 'l2', 'l3', 'l4')) }, storage)
    const { container } = open('/courses/hsk1', storage)
    expect(await screen.findByText('4/4 lessons')).toBeInTheDocument()
    expect(container.querySelector('details')).toBeNull()
    expect(screen.queryByText('You are here')).not.toBeInTheDocument()
  })

  it('numbers lessons across the whole course, not per chapter', async () => {
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: doneState(...req('l1', 'l2')) }, storage)
    open('/courses/hsk1', storage)
    // l3 opens chapter two: it is lesson 3 of the course
    expect(await screen.findByRole('link', { name: /Bài l3/ })).toHaveTextContent(/^3/)
  })

  it('a lesson in parts is one node; the card names the current part', async () => {
    const words = Array.from('一二三四五六七八九十百千万亿甲乙丙', (h) => `word:${h}`)
    const parted = { ...course, chapters: [{ id: 'c1', title: { vi: 'Chương một' }, lessons: [{ ...lesson('p'), words }] }] }
    const fetchFn = createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'hsk1', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: parted }])],
    ]).fetch
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: doneState('p~v1') }, storage)
    open('/courses/hsk1', storage, fetchFn)
    expect(await screen.findByText('Từ vựng 2 · 1/5 parts')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Bài p$/ })).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/courses/hsk1/lessons/p~v2')
    // once for the course, once for its only chapter
    expect(screen.getAllByText('0/1 lessons')).toHaveLength(2)
  })

  it('partial legacy progress does not offer placement again', async () => {
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: doneState('l1~1') }, storage)
    open('/courses/hsk1', storage)
    await screen.findByRole('link', { name: 'Continue' })
    expect(screen.queryByRole('link', { name: 'Placement test' })).not.toBeInTheDocument()
  })

  it('finished: no Continue, finished text, no placement', async () => {
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: doneState(...req('l1', 'l2', 'l3', 'l4')) }, storage)
    open('/courses/hsk1', storage)
    expect(await screen.findByText("You've finished this course.")).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Continue' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Placement test' })).not.toBeInTheDocument()
  })

  it('an intro course has no placement button', async () => {
    const intro = { ...course, intro: true, chapters: [{ id: 'c1', title: { vi: 'Chương một' }, lessons: [lesson('l1')] }] }
    const fetchFn = createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'hsk1', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: intro }])],
    ]).fetch
    open('/courses/hsk1', memoryStorage(), fetchFn)
    expect(await screen.findByRole('heading', { level: 1, name: 'Khoá HSK 1' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Placement test' })).not.toBeInTheDocument()
  })

  it('a course with only lectures has no placement button', async () => {
    const talk = { ...course, chapters: [{ id: 'c1', title: { vi: 'Chương một' }, lessons: [{ ...lesson('l1'), dialogue: null, questions: [], lecture: [{ type: 'say', text: { vi: 'Một' }, examples: [] }] }] }] }
    const fetchFn = createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'hsk1', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: talk }])],
    ]).fetch
    open('/courses/hsk1', memoryStorage(), fetchFn)
    expect(await screen.findByRole('heading', { level: 1, name: 'Khoá HSK 1' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Placement test' })).not.toBeInTheDocument()
  })

  it('an unknown course is not found', async () => {
    open('/courses/nope')
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
  })
})

describe('Test-out', () => {
  it('passing marks the lesson done without SRS writes', async () => {
    const storage = memoryStorage()
    open('/courses/hsk1', storage)
    const user = userEvent.setup()
    const links = await screen.findAllByRole('link', { name: 'Test out' })
    expect(links).toHaveLength(1) // the current lesson only
    await user.click(links[0]!)
    await answer(user, () => screen.queryByText(/You passed/) !== null)
        expect(loadProgress(storage).items).toEqual({})
    expect(screen.getByRole('link', { name: 'Back to the lesson' })).toHaveAttribute('href', '/courses/hsk1/lessons/l1')
    await user.click(screen.getByRole('link', { name: 'Back to the lesson' }))
    expect(Object.keys(loadCourseProgress(storage).hsk1!.lessons).sort()).toEqual(req('l1'))
    expect(await screen.findByText('2/2 parts')).toBeInTheDocument()
  })

  it('an old part link /lessons/l1~1/test tests out the whole lesson', async () => {
    const storage = memoryStorage()
    open('/courses/hsk1/lessons/l1~1/test', storage)
    await answer(userEvent.setup(), () => screen.queryByText(/You passed/) !== null)
    expect(Object.keys(loadCourseProgress(storage).hsk1!.lessons).sort()).toEqual(req('l1'))
  })

  it('failing marks nothing', async () => {
    const storage = memoryStorage()
    open('/courses/hsk1/lessons/l1~d/test', storage)
    const user = userEvent.setup()
    // First what it is for; no question yet
    expect(await screen.findByRole('heading', { name: 'Test out' })).toBeInTheDocument()
    expect(screen.getByText(/With 80% or more/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sai' })).not.toBeInTheDocument()
    await answer(user, () => screen.queryByText(/Not passed/) !== null, true)
    expect(loadCourseProgress(storage)).toEqual({})
    expect(screen.getByText(/^0 of \d+ right\.$/)).toBeInTheDocument()

    // Another try can still pass, and then there is nothing left to retry
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await answer(user, () => screen.queryByText(/You passed/) !== null)
    expect(Object.keys(loadCourseProgress(storage).hsk1!.lessons).sort()).toEqual(req('l1'))
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })
})

describe('Placement', () => {
  it('all right: every lesson done, no SRS writes', async () => {
    const storage = memoryStorage()
    open('/courses/hsk1/placement', storage)
    await answer(userEvent.setup(), () => screen.queryByText("You've finished this course.") !== null)
    expect(screen.getByText(/^Chapters passed: (\d+) of \1\.$/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(Object.keys(loadCourseProgress(storage).hsk1!.lessons).sort()).toEqual(req('l1', 'l2', 'l3', 'l4').sort())
    expect(loadProgress(storage).items).toEqual({})
  })

  it('first chunk all wrong: nothing done, starts at l1', async () => {
    const storage = memoryStorage()
    open('/courses/hsk1/placement', storage)
    await answer(userEvent.setup(), () => screen.queryByText("You'll start at: Bài l1 · Bài khoá") !== null, true)
    expect(screen.getByText(/^Chapters passed: 0 of /)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(loadCourseProgress(storage).hsk1?.lessons).toEqual({})
    expect(screen.getByRole('link', { name: 'Start learning' })).toHaveAttribute('href', '/courses/hsk1/lessons/l1~d')
  })
})
