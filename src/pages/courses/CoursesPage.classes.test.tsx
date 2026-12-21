import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountContext, useAccount, type AccountContextValue } from '../../features/account/accountContext.ts'
import type { MyClass } from '../../features/classes/classesApi.ts'
import { useMyClasses } from '../../features/classes/useMyClasses.ts'
import { ContinueCard } from '../../features/courses/components/ContinueCard.tsx'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { loadCourseProgress, saveCourseProgress } from '../../features/courses/progress.ts'
import { saveSyncState } from '../../features/sync/syncState.ts'
import { markCheckInShown } from '../../features/progress/checkIn.ts'
import { emptyReading } from '../../features/content/reading.ts'
import { createFakeFetch, jsonResponse } from '../../test/fakeFetch.ts'
import { DEFAULT_SETTINGS, saveSettings } from '../../features/settings/settings.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { AppRoutes } from '../../app/AppRoutes.tsx'
import { CourseToday } from '../../features/courses/components/CourseToday.tsx'
import { CourseGate } from './CourseGate.tsx'
import { CoursesPage } from './CoursesPage.tsx'

vi.mock('../../features/classes/useMyClasses.ts', async (original) => ({ ...(await original<object>()), useMyClasses: vi.fn() }))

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
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/courses/school/lessons/l1~d')
  })

  it('is then the only course card on Home', async () => {
    classes([member('Lớp A', ['k2'])])
    renderWithProviders(<><ContinueCard /><CourseToday /></>, { contentConfig: config, fetchFn })
    expect(await screen.findByRole('link', { name: 'Continue' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start the first lesson' })).not.toBeInTheDocument()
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

  it.each(['/courses/school', '/courses/school/lessons/l1', '/courses/school/lessons/l1~d', '/courses/school/lessons/l1/test'])('is locked at %s too', async (path) => {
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
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, studyLanguage: 'zh' }, storage)
    const first = open('/courses/school', storage)
    expect(await screen.findByRole('status')).toBeInTheDocument()
    expect(screen.queryByText(reason)).not.toBeInTheDocument()
    first.unmount()
    classes([], 'network')
    open('/courses/school')
    expect(await screen.findByText('Chương')).toBeInTheDocument()
  })

  const questions = Array.from({ length: 6 }, () => ({ prompt: { vi: 'Hỏi' }, options: [{ vi: 'Đúng' }, { vi: 'Sai' }], answer: 0 }))
  const withQuestions = (c: ReturnType<typeof course>) => ({ ...c, chapters: c.chapters.map((ch) => ({ ...ch, lessons: ch.lessons.map((l) => ({ ...l, questions })) })) })
  const quizFetch = createFakeFetch([
    [/select=content_id,kind/, jsonResponse([{ content_id: 'k1', kind: 'course', slug: 'hsk1', version: 1 }, { content_id: 'k2', kind: 'course', slug: 'school', version: 1 }])],
    [/select=content_id,data/, jsonResponse([{ content_id: 'k1', data: course('Khoá HSK 1', 1) }, { content_id: 'k2', data: { ...withQuestions(course('Khoá Trường', 2)), requires: 'hsk1' } }])],
  ]).fetch
  const openPlacement = (storage = memoryStorage()) => renderWithProviders(<AppRoutes />, { path: '/courses/school/placement', storage, contentConfig: config, fetchFn: quizFetch })

  it('the placement test opens although the course is locked, and the lock screen leads to it', async () => {
    const first = open('/courses/school')
    expect(await screen.findByRole('link', { name: 'Placement test' })).toHaveAttribute('href', '/courses/school/placement')
    first.unmount()
    openPlacement()
    await userEvent.click(await screen.findByRole('button', { name: 'Start' }))
    expect(await screen.findByRole('button', { name: 'Đúng' })).toBeInTheDocument()
    expect(screen.queryByText(reason)).not.toBeInTheDocument()
  })

  it.each([
    ['Đúng', true],
    ['Sai', false],
  ])('answering %s in placement: opens the course %s', async (option, opens) => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    openPlacement(storage)
    await user.click(await screen.findByRole('button', { name: 'Start' }))
    const end = () => screen.queryByRole('link', { name: opens ? 'Start learning' : 'Go to Khoá HSK 1' })
    for (let i = 0; i < 40 && !end(); i++) {
      const choice = await waitFor(() => screen.queryByRole('button', { name: option }) ?? screen.queryByRole('button', { name: 'Continue' }) ?? end()!)
      if (end()) break
      await user.click(choice)
      const check = screen.queryByRole('button', { name: 'Check' })
      if (check) await user.click(check)
    }
    expect(end()).toBeInTheDocument()
    expect(Object.keys(loadCourseProgress(storage).school!.lessons).length > 0).toBe(opens)
  })

  it('Home offers placement for a locked course', async () => {
    const introFirst = createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'k1', kind: 'course', slug: 'nhap-mon', version: 1 }, { content_id: 'k2', kind: 'course', slug: 'school', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'k1', data: { ...course('Nhập môn', 1), intro: true } }, { content_id: 'k2', data: { ...course('Khoá Trường', 2), requires: 'nhap-mon' } }])],
    ]).fetch
    renderWithProviders(<CourseToday />, { contentConfig: config, fetchFn: introFirst })
    expect(await screen.findByRole('button', { name: 'Start the first lesson' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /placement/i })).toHaveAttribute('href', '/courses/school/placement')
  })

  it('stays open for whoever is inside when the lock turns on, and locks once they left', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    const current = { lessonId: 'l1~d', step: 1, seed: 1, fingerprint: 'x', firstTry: { correct: 0, graded: 0 }, updatedAt: '2026-12-01T00:00:00.000Z' }
    saveCourseProgress({ school: { lessons: {}, current } }, storage)
    function Player() {
      const { clearCurrent } = useCourseProgress()
      return <button onClick={() => clearCurrent('school')}>fail the part</button>
    }
    const page = (
      <>
        <CourseGate>{(slug) => (slug === 'school' ? <Player /> : <p>other course</p>)}</CourseGate>
        <Link to="/courses/hsk1">to hsk1</Link>
        <Link to="/courses/school">to school</Link>
      </>
    )
    renderWithProviders(
      <Routes>
        <Route path="/courses/:courseSlug" element={page} />
      </Routes>,
      { path: '/courses/school', storage, contentConfig: config, fetchFn: locked },
    )
    await user.click(await screen.findByRole('button', { name: 'fail the part' }))
    expect(screen.getByRole('button', { name: 'fail the part' })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'to hsk1' }))
    expect(await screen.findByText('other course')).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'to school' }))
    expect(await screen.findByText(reason)).toBeInTheDocument()
  })

  describe('while the app cannot know', () => {
    afterEach(() => vi.useRealTimers())
    const signedIn = { enabled: true, loading: false, user: { id: 'u', email: null } }
    function WithAccount({ account }: { account: Partial<AccountContextValue> }) {
      return (
        <AccountContext value={{ ...useAccount(), ...account }}>
          <AppRoutes />
        </AccountContext>
      )
    }
    const openAs = (account: Partial<AccountContextValue>) =>
      renderWithProviders(<WithAccount account={account} />, { path: '/courses/school', contentConfig: config, fetchFn: locked })
    const synced = () => saveSyncState({ userId: 'u', syncedAt: 'T1', dirty: false })

    it('opens after ten seconds of waiting', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      classes([], null, true)
      const storage = memoryStorage()
      saveSettings({ ...DEFAULT_SETTINGS, studyLanguage: 'zh' }, storage)
      open('/courses/school', storage)
      expect(await screen.findByText('Loading courses…')).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(8_000))
      expect(screen.queryByText('Chương')).not.toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(2_500))
      expect(screen.getByText('Chương')).toBeInTheDocument()
    })

    it('waits while the account loads', async () => {
      openAs({ enabled: true, loading: true })
      await act(() => new Promise((r) => setTimeout(r, 50)))
      expect(screen.getByText('Loading courses…')).toBeInTheDocument()
      expect(screen.queryByText(reason)).not.toBeInTheDocument()
    })

    it('opens when there is no session but this browser still holds an account', async () => {
      synced()
      openAs({ enabled: true })
      expect(await screen.findByText('Chương')).toBeInTheDocument()
    })

    it('locks for someone signed out', async () => {
      openAs({ enabled: true })
      expect(await screen.findByText(reason)).toBeInTheDocument()
    })

    it('waits for the first sync on a new device, and opens if it fails', async () => {
      const waiting = openAs({ ...signedIn, syncStatus: 'syncing' })
      await act(() => new Promise((r) => setTimeout(r, 50)))
      expect(screen.getByText('Loading courses…')).toBeInTheDocument()
      waiting.unmount()
      openAs({ ...signedIn, syncStatus: 'error' })
      expect(await screen.findByText('Chương')).toBeInTheDocument()
    })

    it('locks after the first sync, also during later ones', async () => {
      const first = openAs({ ...signedIn, syncStatus: 'synced' })
      expect(await screen.findByText(reason)).toBeInTheDocument()
      first.unmount()
      synced()
      openAs({ ...signedIn, syncStatus: 'syncing' })
      expect(await screen.findByText(reason)).toBeInTheDocument()
    })
  })

  describe('with only an empty entry on the locked course', () => {
    const started = () => {
      const storage = memoryStorage()
      saveCourseProgress({ school: { lessons: {} } }, storage)
      return { storage, contentConfig: config, fetchFn: locked }
    }

    it.each([false, true])('Home offers the beginner start (classes loading: %s)', async (loading) => {
      classes([], null, loading)
      renderWithProviders(<><ContinueCard /><CourseToday /></>, started())
      expect(await screen.findByRole('button', { name: 'Start the first lesson' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Continue' })).not.toBeInTheDocument()
    })

    it('the big card is another course while the classes load', async () => {
      classes([], null, true)
      renderWithProviders(<CoursesPage />, started())
      expect(await screen.findByRole('heading', { level: 2, name: 'Khoá HSK 1' })).toBeInTheDocument()
    })
  })

  it('after the intro, Home and the last part skip a course that may turn out locked while the classes load', async () => {
    classes([], null, true)
    const three = createFakeFetch([
      [/select=content_id,kind/, jsonResponse(['intro', 'school', 'free'].map((slug) => ({ content_id: slug, kind: 'course', slug, version: 1 })))],
      [/select=content_id,data/, jsonResponse([
        { content_id: 'intro', data: { ...course('Nhập môn', 1), intro: true } },
        { content_id: 'school', data: { ...course('Khoá Trường', 2), requires: 'free' } },
        { content_id: 'free', data: course('Khoá Tự Do', 3) },
      ])],
    ]).fetch
    const storage = memoryStorage()
    saveCourseProgress({ intro: done('l1~d', 'l2~d') }, storage)
    const home = renderWithProviders(<CourseToday />, { storage, contentConfig: config, fetchFn: three })
    expect(await screen.findByRole('link', { name: /Khoá/ })).toHaveAttribute('href', '/courses/free')
    home.unmount()
    markCheckInShown(new Date())
    renderWithProviders(<AppRoutes />, { path: '/courses/intro/lessons/l2~d', storage, contentConfig: config, fetchFn: three })
    await userEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('button', { name: /Khoá Tự Do/ })).toBeInTheDocument()
  })
})
