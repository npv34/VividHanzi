import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AccountContext } from '../features/account/accountContext.ts'
import * as classesApi from '../features/classes/classesApi.ts'
import { MyClassesProvider } from '../features/classes/MyClassesProvider.tsx'
import { emptyReading } from '../features/content/reading.ts'
import { saveCourseProgress } from '../features/courses/progress.ts'
import { createFakeFetch, jsonResponse } from '../test/fakeFetch.ts'
import { createEmptyProgress, recordAnswer } from '../features/progress/progress.ts'
import { saveProgress } from '../features/progress/storage.ts'
import { loadSettings, saveSettings } from '../features/settings/settings.ts'
import type { ProgressData } from '../features/progress/types.ts'
import { memoryStorage } from '../test/memoryStorage.ts'
import { renderWithProviders } from '../test/renderWithProviders.tsx'
import { getLanguagePack, type LanguageFeature } from '../languages/index.ts'
import { LanguagePackContext } from '../languages/LanguagePackContext.ts'
import { DashboardPage } from './DashboardPage.tsx'

function renderDashboard(progress: ProgressData = createEmptyProgress()) {
  const storage = memoryStorage()
  saveProgress(progress, storage)
  renderWithProviders(<DashboardPage />, { storage })
}

vi.mock('../features/account/supabase.ts', async (original) => ({
  ...(await original<typeof import('../features/account/supabase.ts')>()),
  getSupabaseConfig: () => ({ url: 'u', publishableKey: 'k' }),
  loadSupabaseClient: () => Promise.resolve({}),
}))
vi.mock('../features/classes/classesApi.ts', () => ({ myClasses: vi.fn(() => Promise.resolve([])) }))

const contentConfig = { url: 'https://x.supabase.co', publishableKey: 'k' }

/** One published course "hsk1" with lessons l1 and l2. */
function oneCourseFetch() {
  const lesson = (id: string) => ({ id, title: { vi: `Bài ${id}` }, words: [], grammar: [], sentences: [], dialogue: emptyReading(), questions: [] })
  return createFakeFetch([
    [/select=content_id,kind/, jsonResponse([{ content_id: 'b', kind: 'course', slug: 'hsk1', version: 1 }])],
    [
      /select=content_id,data/,
      jsonResponse([{ content_id: 'b', data: { title: { vi: 'Khoá 1' }, description: { vi: 'M' }, level: 1, chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [lesson('l1'), lesson('l2')] }] } }]),
    ],
  ]).fetch
}

describe('DashboardPage', () => {
  it('shows no reminder for a member row, and does not load classes when signed out', async () => {
    vi.mocked(classesApi.myClasses).mockClear()
    renderDashboard()
    expect(classesApi.myClasses).not.toHaveBeenCalled()

    vi.mocked(classesApi.myClasses).mockResolvedValue([{ classId: 'c', name: 'N', teacherName: 'T', status: 'member', archived: false, courseIds: [] }])
    const noop = () => Promise.resolve()
    renderWithProviders(
      <AccountContext value={{ enabled: true, loading: false, user: { id: 'u', email: null }, syncStatus: 'idle', signInWithGoogle: noop, sendEmailLink: noop, signOut: noop }}>
        <MyClassesProvider>
          <DashboardPage />
        </MyClassesProvider>
      </AccountContext>,
    )
    await vi.waitFor(() => expect(classesApi.myClasses).toHaveBeenCalled())
    expect(screen.queryByRole('link', { name: /invited you/ })).not.toBeInTheDocument()
  })

  it('reminds a signed-in user of a class invitation', async () => {
    vi.mocked(classesApi.myClasses).mockResolvedValue([{ classId: 'c', name: 'N', teacherName: 'T', status: 'invited', archived: false, courseIds: [] }])
    const noop = () => Promise.resolve()
    renderWithProviders(
      <AccountContext value={{ enabled: true, loading: false, user: { id: 'u', email: null }, syncStatus: 'idle', signInWithGoogle: noop, sendEmailLink: noop, signOut: noop }}>
        <MyClassesProvider>
          <DashboardPage />
        </MyClassesProvider>
      </AccountContext>,
    )

    expect(await screen.findByRole('link', { name: 'A teacher invited you to a class. See your invitation.' })).toHaveAttribute('href', '/profile')
  })

  it('shows no reminder when the only invitation is to an archived class', async () => {
    vi.mocked(classesApi.myClasses).mockClear().mockResolvedValue([{ classId: 'c', name: 'N', teacherName: 'T', status: 'invited', archived: true, courseIds: [] }])
    const noop = () => Promise.resolve()
    renderWithProviders(
      <AccountContext value={{ enabled: true, loading: false, user: { id: 'u', email: null }, syncStatus: 'idle', signInWithGoogle: noop, sendEmailLink: noop, signOut: noop }}>
        <MyClassesProvider>
          <DashboardPage />
        </MyClassesProvider>
      </AccountContext>,
    )
    await vi.waitFor(() => expect(classesApi.myClasses).toHaveBeenCalled())
    expect(screen.queryByRole('link', { name: /invited you/ })).not.toBeInTheDocument()
  })

  it("asks a new user with no course how long to study, and shows Today's Word", async () => {
    renderDashboard()

    expect(screen.getByRole('group', { name: 'How long do you want to study each day?' })).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: "Today's Word" })).toBeInTheDocument()
    expect(screen.queryByText(/^\d+ days?$/)).not.toBeInTheDocument()
    // Moved off Home: Study tab, Profile and Statistics have them
    expect(screen.queryByRole('link', { name: 'Start session' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Tones' })).not.toBeInTheDocument()
    expect(screen.queryByText('Due for review')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'My Studies' })).not.toBeInTheDocument()
    expect(screen.queryByRole('progressbar', { name: /^Words:/ })).not.toBeInTheDocument()
  })

  it('shows the streak beside the title', () => {
    const now = new Date()
    let progress = recordAnswer(createEmptyProgress(), 'word:朋友', false, now)
    progress = recordAnswer(progress, 'word:谢谢', true, now)

    renderDashboard(progress)

    expect(screen.getByRole('link', { name: '1 day. See study streak' })).toHaveAttribute('href', '/streak')
  })

  it('still opens the streak page once the streak is lost', () => {
    renderDashboard(recordAnswer(createEmptyProgress(), 'word:朋友', true, new Date(2026, 0, 5)))
    expect(screen.getByRole('link', { name: '0 days. See study streak' })).toHaveAttribute('href', '/streak')
  })

  it('offers the due review even with no published course', () => {
    renderDashboard(recordAnswer(createEmptyProgress(), 'word:朋友', false, new Date())) // due today

    expect(screen.getByText('Words due: 1')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start review' })).toHaveAttribute('href', '/study/practice?focus=review')
  })

  it('offers a quick review when words are learned but none is due', () => {
    renderDashboard(recordAnswer(createEmptyProgress(), 'word:朋友', true, new Date()))

    expect(screen.getByRole('link', { name: 'Review more' })).toHaveAttribute('href', '/study/practice?focus=review')
  })

  it('offers no review before anything is learned', () => {
    renderDashboard()

    expect(screen.queryByRole('heading', { name: "Today's review" })).not.toBeInTheDocument()
  })

  it("shows how far today's answers are from the daily goal", () => {
    let progress = createEmptyProgress()
    for (let index = 0; index < 5; index++) progress = recordAnswer(progress, 'word:谢谢', true, new Date())
    renderDashboard(progress)

    expect(screen.getByRole('progressbar', { name: 'Daily goal: 5 of 20 answers' })).toBeInTheDocument()
    expect(screen.getByText(/15 more to reach it/)).toBeInTheDocument()
  })

  it('the choice of minutes sets the daily goal', async () => {
    const storage = memoryStorage()
    renderWithProviders(<DashboardPage />, { storage })
    expect(screen.getByRole('radio', { name: '10 min ≈ 20 answers' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: '15 min ≈ 30 answers' }))
    expect(loadSettings(storage).dailyGoal).toBe(30)
  })

  it('shows the week: goal reached, studied, and nothing', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 16, 12) }) // a Wednesday
    try {
      const day = (answers: number) => ({ answers, correct: answers })
      renderDashboard({ ...createEmptyProgress(), activity: { '2026-12-13': day(50), '2026-12-14': day(20), '2026-12-16': day(5) } })
      const days = within(screen.getByRole('list', { name: 'This week' })).getAllByRole('listitem')
      expect(days.map((item) => item.textContent)).toEqual(['MonGoal reached', 'Tue', 'WedStudied, under the goal', 'Thu', 'Fri', 'Sat', 'Sun'])
      expect(days[2]).toHaveAttribute('aria-current', 'date')
      // The streak beside the title is the only day count
      expect(screen.queryByText(/in a row/)).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it("shows today's word and opens it in the dictionary", async () => {
    renderDashboard()

    const card = await screen.findByRole('region', { name: "Today's Word" })
    const link = await within(card).findByRole('link')
    expect(link.getAttribute('href')).toMatch(/^\/(vocabulary|characters)\//)
    expect(within(card).getByText(/^HSK [345]$/)).toBeInTheDocument()
  })

  it('on day one with a course offers its first lesson and the placement test', async () => {
    renderWithProviders(<DashboardPage />, {
      storage: memoryStorage(), // no saved course progress = day one
      contentConfig,
      fetchFn: oneCourseFetch(),
    })

    expect(await screen.findByRole('button', { name: 'Start the first lesson' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /placement test/ })).toBeInTheDocument()
  })

  it('with a course in progress leads with Continue and hides the onboarding', async () => {
    const storage = memoryStorage()
    saveCourseProgress({ hsk1: { lessons: { 'l1~d': { status: 'done', score: 1, at: '2026-01-01T00:00:00.000Z' } } } }, storage)
    renderWithProviders(<DashboardPage />, { storage, contentConfig, fetchFn: oneCourseFetch() })

    expect(await screen.findByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/courses/hsk1/lessons/l2~d')
    expect(screen.queryByRole('button', { name: 'Start the first lesson' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /placement test/ })).not.toBeInTheDocument()
  })

  it("leaves Today's Word out for a language without it", async () => {
    const pack = { ...getLanguagePack('zh'), features: new Set<LanguageFeature>(['dictionary']) }
    const storage = memoryStorage()
    saveProgress(createEmptyProgress(), storage)
    renderWithProviders(<LanguagePackContext value={pack}><DashboardPage /></LanguagePackContext>, { storage })
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: "Today's Word" })).not.toBeInTheDocument()
  })

  it('lets a learner switch language only when courses come in both', async () => {
    const lesson = { id: 'l1', title: { vi: 'Bài' }, words: [], grammar: [], sentences: [], dialogue: emptyReading(), questions: [] }
    const data = (title: string, language?: string) => ({ title: { vi: title }, description: { vi: '' }, level: 1, ...(language && { language }), chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [lesson] }] })
    const both = createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'a', kind: 'course', slug: 'hsk1', version: 1 }, { content_id: 'b', kind: 'course', slug: 'han1', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'a', data: data('HSK 1') }, { content_id: 'b', data: data('Hàn 1', 'ko') }])],
    ]).fetch
    renderWithProviders(<DashboardPage />, { contentConfig, fetchFn: both })
    const group = await screen.findByRole('group', { name: 'Studying' })
    expect(within(group).getByRole('button', { name: 'Chinese' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(group).getByRole('button', { name: 'Korean' })).toBeInTheDocument()
  })

  it('has no language switch with Chinese courses only', async () => {
    renderWithProviders(<DashboardPage />, { contentConfig, fetchFn: oneCourseFetch() })
    await screen.findByRole('button', { name: 'Start the first lesson' })
    expect(screen.queryByRole('group', { name: 'Studying' })).not.toBeInTheDocument()
  })

  it('offers the way back to Chinese to a learner on Korean with no Korean course left', async () => {
    const storage = memoryStorage()
    saveSettings({ ...loadSettings(storage), studyLanguage: 'ko' }, storage)
    renderWithProviders(<DashboardPage />, { storage, contentConfig, fetchFn: oneCourseFetch() })
    const group = await screen.findByRole('group', { name: 'Studying' })
    expect(within(group).getByRole('button', { name: 'Chinese' })).toBeInTheDocument()
  })
})
