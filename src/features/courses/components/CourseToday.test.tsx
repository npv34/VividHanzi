import { emptyReading } from '../../content/reading.ts'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../../app/AppRoutes.tsx'
import { createFakeFetch, jsonResponse } from '../../../test/fakeFetch.ts'
import { memoryStorage } from '../../../test/memoryStorage.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { createEmptyProgress, recordAnswer, recordWritingAnswer } from '../../progress/progress.ts'
import { toDateKey } from '../../../lib/dates.ts'
import { questionKey } from '../../progress/mistakes.ts'
import { saveProgress } from '../../progress/storage.ts'
import type { Mistake } from '../../progress/types.ts'
import { loadSettings, saveSettings } from '../../settings/settings.ts'
import { loadCourseProgress, saveCourseProgress } from '../progress.ts'
import { usePublishedCourses } from '../usePublishedCourses.ts'
import { CourseToday } from './CourseToday.tsx'

const config = { url: 'https://x.supabase.co', publishableKey: 'k' }
const lesson = (id: string) => ({
  id,
  title: { vi: `Bài ${id}` },
  words: [],
  grammar: [],
  sentences: [],
  dialogue: emptyReading(),
  questions: ['Hỏi', 'Hỏi 2', 'Hỏi 3', 'Hỏi 4', 'Hỏi 5', 'Hỏi 6'].map((prompt) => ({ prompt: { vi: prompt }, options: [{ vi: 'Đúng' }, { vi: 'Sai' }], answer: 0 })),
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

/** Shows once the published courses are in, so tests can tell the loading render from the real one. */
function CoursesLoaded() {
  return usePublishedCourses().courses.length > 0 ? <p>courses loaded</p> : null
}
const lecture = (id: string) => ({ id, title: { vi: `Giảng ${id}` }, words: [], grammar: [], sentences: [], dialogue: null, questions: [], lecture: [{ type: 'say', text: { vi: 'Một' }, examples: [] }] })
const introData = { title: { vi: 'Nhập môn' }, description: { vi: '' }, level: null, intro: true, chapters: [{ id: 'ci', title: { vi: 'Chương' }, lessons: [lecture('i1'), lecture('i2')] }] }
/** An intro course published beside HSK 2 and HSK 1 (`withHsk` off: on its own). */
const introFetch = (withHsk = true) =>
  createFakeFetch([
    [/select=content_id,kind/, jsonResponse([{ content_id: 'i', kind: 'course', slug: 'intro', version: 1 }, ...(withHsk ? [{ content_id: 'a', kind: 'course', slug: 'hsk2', version: 1 }, { content_id: 'b', kind: 'course', slug: 'hsk1', version: 1 }] : [])])],
    [/select=content_id,data/, jsonResponse([{ content_id: 'i', data: introData }, ...(withHsk ? [{ content_id: 'a', data: course('Khoá 2', 2, ['m1']) }, { content_id: 'b', data: course('Khoá 1', 1, ['l1', 'l2']) }] : [])])],
  ]).fetch
const open = (storage = memoryStorage(), dueCount = 0, fetch = fetchFn) =>
  renderWithProviders(
    <>
      <CourseToday dueCount={dueCount} canReview={dueCount > 0} />
      <CoursesLoaded />
      <AppRoutes />
    </>,
    { path: '/nowhere', storage, contentConfig: config, fetchFn: fetch },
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

  describe('with an intro course', () => {
    it('day one: beginner opens the intro, placement goes to the lowest other course', async () => {
      const storage = memoryStorage()
      open(storage, 0, introFetch())
      expect(await screen.findByRole('link', { name: 'Placement test' })).toHaveAttribute('href', '/courses/hsk1/placement')
      await userEvent.setup().click(screen.getByRole('button', { name: "I'm a beginner" }))
      await waitFor(() => expect(loadCourseProgress(storage).intro).toBeDefined())
      expect(await screen.findByRole('link', { name: /^Continue:/ })).toHaveAttribute('href', expect.stringMatching(/^\/courses\/intro\/lessons\/i1~/))
      expect(loadCourseProgress(storage).hsk1).toBeUndefined()
    })

    it('day one with a lecture-only course: no placement button', async () => {
      const only = createFakeFetch([
        [/select=content_id,kind/, jsonResponse([{ content_id: 'l', kind: 'course', slug: 'talk', version: 1 }])],
        [/select=content_id,data/, jsonResponse([{ content_id: 'l', data: { ...introData, intro: false } }])],
      ]).fetch
      open(memoryStorage(), 0, only)
      expect(await screen.findByRole('button', { name: "I'm a beginner" })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Placement test' })).not.toBeInTheDocument()
    })

    it('day one with only the intro: no placement button', async () => {
      open(memoryStorage(), 0, introFetch(false))
      expect(await screen.findByRole('button', { name: "I'm a beginner" })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Placement test' })).not.toBeInTheDocument()
    })

    it('finished: goes on to the course, also beside the review button', async () => {
      const storage = memoryStorage()
      saveCourseProgress({ intro: done('i1~b', 'i2~b') }, storage)
      open(storage, 3, introFetch())
      expect(await screen.findByRole('link', { name: 'Go to Khoá 1' })).toHaveAttribute('href', '/courses/hsk1')
      expect(screen.getByRole('link', { name: 'Review today: 3 words' })).toBeInTheDocument()
      expect(screen.queryByText("You've finished this course.")).not.toBeInTheDocument()
    })

    it('finished with nothing to go on to: as for any finished course', async () => {
      const storage = memoryStorage()
      saveCourseProgress({ intro: done('i1~b', 'i2~b') }, storage)
      open(storage, 0, introFetch(false))
      expect(await screen.findByText("You've finished this course.")).toBeInTheDocument()
    })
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

  describe('the book of mistakes', () => {
    const old = '2026-01-01T00:00:00.000Z'
    const ref = (text: string) => questionKey({ kind: 'comprehension', text: `${text}\n\nĐúng`, course: 'hsk1', lesson: 'l1' })
    const withBook = (texts: string[], progress = createEmptyProgress(), patch: Partial<Mistake> = {}) => {
      const storage = memoryStorage()
      saveProgress({ ...progress, mistakes: Object.fromEntries(texts.map((text) => [ref(text), { wrong: 1, wrongAt: old, changedAt: old, ...patch }])) }, storage)
      return storage
    }

    it('offers the review for a question to ask again, with no word learned', async () => {
      open(withBook(['Hỏi']))
      expect(await screen.findByRole('link', { name: 'Quick review' })).toHaveAttribute('href', '/study/practice?focus=review')
      expect(screen.queryByText(/^Today's focus/)).not.toBeInTheDocument()
    })

    it.each([
      ['was removed', withBook(['Đã gỡ', 'Cũng gỡ'])],
      ['was right today', withBook(['Hỏi'], undefined, { rightOn: toDateKey(new Date()) })],
      ['left the book', withBook(['Hỏi'], undefined, { left: true })],
    ])('offers nothing when the question %s', async (_, storage) => {
      open(storage)
      await screen.findByText('courses loaded')
      expect(screen.queryByRole('link', { name: 'Quick review' })).not.toBeInTheDocument()
      expect(screen.queryByText(/^Today's focus/)).not.toBeInTheDocument()
    })

    it('names the weak points, then the weak skill, two at most', async () => {
      let progress = createEmptyProgress()
      for (let i = 0; i < 20; i++) progress = recordAnswer(progress, 'word:你好', i < 10, new Date(), { tones: i < 10 })
      const storage = withBook(['Hỏi', 'Hỏi 2'], progress)
      open(storage, 1)
      await screen.findByText('courses loaded')
      expect(screen.getByText("Today's focus: Reading · Tones (50% right)")).toBeInTheDocument()
    })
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
      await screen.findByText('courses loaded')
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', '/study/practice?focus=writing-mistakes')
    })

    it('has no link when there are none', async () => {
      open(memoryStorage(), 3)
      await screen.findByText('courses loaded')
      expect(screen.getByRole('link', { name: 'Review today: 3 words' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: /written wrong/ })).not.toBeInTheDocument()
    })

    it('day one: shows it next to the start choices', async () => {
      open(wrongStorage(2))
      await screen.findByText('courses loaded')
      expect(screen.getByRole('button', { name: "I'm a beginner" })).toBeInTheDocument()
      expect(screen.getByRole('link', { name })).toBeInTheDocument()
    })

    it('shows it with a lesson to continue and nothing due', async () => {
      const storage = wrongStorage(2)
      saveCourseProgress({ hsk1: done('l1~d') }, storage)
      open(storage)
      await screen.findByText('courses loaded')
      expect(screen.getByRole('link', { name })).toBeInTheDocument()
      expect(screen.queryByText("You've finished this course.")).not.toBeInTheDocument()
    })

    it('shows it once the course is finished', async () => {
      const storage = wrongStorage(2)
      saveCourseProgress({ hsk1: done('l1~d', 'l1~t', 'l2~d', 'l2~t') }, storage)
      open(storage)
      await screen.findByText('courses loaded')
      expect(screen.getByText("You've finished this course.")).toBeInTheDocument()
      expect(screen.getByRole('link', { name })).toBeInTheDocument()
    })

    it('shows nothing with a lesson to continue, nothing due and no mistakes', async () => {
      const storage = memoryStorage()
      saveCourseProgress({ hsk1: done('l1~d') }, storage)
      open(storage)
      await screen.findByText('courses loaded')
      expect(screen.queryByRole('link', { name: /written wrong/ })).not.toBeInTheDocument()
    })
  })

  describe("today's focus", () => {
    /** Tones right 11 times out of 20: 55%. */
    const weakTones = () => {
      let progress = createEmptyProgress()
      for (let i = 0; i < 20; i++) progress = recordAnswer(progress, 'word:你好', i < 11, new Date(), { tones: i < 11 })
      return progress
    }

    it('names the weakest skill above the review button', async () => {
      const storage = memoryStorage()
      saveProgress(weakTones(), storage)
      open(storage, 3)
      await screen.findByText('courses loaded')
      expect(screen.getByText("Today's focus: Tones (55% right)")).toBeInTheDocument()
    })
    it('says nothing when no skill is under 80%', async () => {
      const storage = memoryStorage()
      let progress = createEmptyProgress()
      for (let i = 0; i < 20; i++) progress = recordAnswer(progress, 'word:你好', i < 18, new Date(), { tones: i < 18 })
      saveProgress(progress, storage)
      open(storage, 3)
      await screen.findByText('courses loaded')
      expect(screen.queryByText(/Today's focus/)).not.toBeInTheDocument()
    })
    it('skips tones when every tone exercise is turned off', async () => {
      const storage = memoryStorage()
      saveProgress(weakTones(), storage)
      const settings = loadSettings(storage)
      saveSettings({ ...settings, exerciseTypes: settings.exerciseTypes.filter((type) => type !== 'tone-choice') }, storage)
      open(storage, 3)
      await screen.findByText('courses loaded')
      expect(screen.queryByText(/Today's focus/)).not.toBeInTheDocument()
    })
  })
})
