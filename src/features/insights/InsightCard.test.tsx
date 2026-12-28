import { useSyncExternalStore } from 'react'
import { act, cleanup, configure, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountContext } from '../account/accountContext.ts'
import * as classesApi from '../classes/classesApi.ts'
import { MyClassesProvider } from '../classes/MyClassesProvider.tsx'
import { createEmptyProgress, recordAnswer } from '../progress/progress.ts'
import { saveCourseProgress } from '../courses/progress.ts'
import { saveProgress } from '../progress/storage.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { getLanguagePack } from '../../languages/index.ts'
import { LanguagePackContext } from '../../languages/LanguagePackContext.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { InsightCard } from './InsightCard.tsx'
import { toDateKey } from '../../lib/dates.ts'
import { weekOf } from './summary.ts'

const config = vi.hoisted(() => ({ value: { url: 'u', publishableKey: 'k' } as { url: string; publishableKey: string } | null }))
const invoke = vi.hoisted(() => vi.fn())
vi.mock('../account/supabase.ts', async (original) => ({
  ...(await original<typeof import('../account/supabase.ts')>()),
  getSupabaseConfig: () => config.value,
  loadSupabaseClient: () =>
    Promise.resolve({
      from: () => {
        throw new Error('the note comes only through the function')
      },
      functions: { invoke },
    }),
}))
const content = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  const state = { value: { status: 'ready', courses: [] as unknown[] } }
  return {
    state,
    set(value: typeof state.value) {
      state.value = value
      listeners.forEach((l) => l())
    },
    subscribe(l: () => void) {
      listeners.add(l)
      return () => listeners.delete(l)
    },
  }
})
vi.mock('../courses/usePublishedCourses.ts', () => ({
  usePublishedCourses: () => useSyncExternalStore(content.subscribe, () => content.state.value),
}))
vi.mock('../classes/classesApi.ts', () => ({ myClasses: vi.fn(() => Promise.resolve([])) }))

const noop = () => Promise.resolve()
function renderCard(signedIn = true, answered = 10, loading = false, code: 'zh' | 'ko' = 'zh') {
  const storage = memoryStorage()
  saveCourseProgress({ hsk1: { lessons: {} } }, storage)
  let progress = createEmptyProgress()
  for (let i = 0; i < answered; i++) progress = recordAnswer(progress, 'word:你好', true, new Date())
  saveProgress(progress, storage)
  renderWithProviders(
    <AccountContext value={{ enabled: true, loading, user: signedIn ? { id: 'u', email: null } : null, syncStatus: 'idle', signInWithGoogle: noop, sendEmailLink: noop, signOut: noop }}>
      <LanguagePackContext value={getLanguagePack(code)}>
        <MyClassesProvider>
          <InsightCard />
        </MyClassesProvider>
      </LanguagePackContext>
    </AccountContext>,
    { storage },
  )
}

beforeEach(() => {
  localStorage.clear()
  content.state.value = { status: 'ready', courses: [] }
  config.value = { url: 'u', publishableKey: 'k' }
  invoke.mockReset().mockResolvedValue({ data: { text: 'Fresh note', actions: ['quick_review'], week: weekOf(new Date()) }, error: null })
  vi.mocked(classesApi.myClasses).mockReset().mockResolvedValue([])
})

describe('InsightCard', () => {
  it("shows the row the function returns, with its buttons and the disclaimer", async () => {
    invoke.mockResolvedValue({ data: { text: 'Saved note', actions: ['quick_review', 'difficult', 'bogus'], week: weekOf(new Date()) }, error: null })
    renderCard()

    expect(await screen.findByText('Saved note')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Quick review' })).toHaveAttribute('href', '/study/practice?focus=review')
    expect(screen.getByRole('link', { name: 'Difficult words' })).toHaveAttribute('href', '/study/practice?focus=difficult')
    expect(screen.getByText('Written by AI from your study numbers.')).toBeInTheDocument()
  })

  it('shows the saved note at once, before the session is known and while asking again', async () => {
    renderCard()
    await screen.findByText('Fresh note')
    cleanup()
    invoke.mockReturnValue(new Promise(() => {}))

    renderCard(false, 10, true)
    expect(screen.getByText('Fresh note')).toBeInTheDocument()
    cleanup()
    renderCard()
    expect(screen.getByText('Fresh note')).toBeInTheDocument()
  })

  it('keeps the saved note when offline, and drops it once turned off, then shows no outline', async () => {
    renderCard()
    await screen.findByText('Fresh note')
    cleanup()
    invoke.mockClear().mockResolvedValue({ data: null, error: Object.assign(new Error('x'), { context: new TypeError('fetch failed') }) })
    renderCard()
    await vi.waitFor(() => expect(invoke).toHaveBeenCalled())
    await act(async () => {})
    expect(screen.getByText('Fresh note')).toBeInTheDocument()
    cleanup()

    invoke.mockResolvedValue({ data: null, error: Object.assign(new Error('409'), { context: new Response('{}', { status: 409 }) }) })
    renderCard()
    await vi.waitFor(() => expect(screen.queryByText('Tips for this week')).not.toBeInTheDocument())
    cleanup()
    renderCard()
    expect(screen.queryByText('Tips for this week')).not.toBeInTheDocument()
  })

  it.each([
    ["last week's", { userId: 'u', week: '2020-01-06', text: 'Old note', actions: [] }, true, false],
    ["someone else's", { userId: 'other', week: weekOf(new Date()), text: 'Old note', actions: [] }, true, false],
    ['a signed-out', { userId: 'u', week: weekOf(new Date()), text: 'Old note', actions: [] }, false, false],
  ])('never shows %s note', (_name, saved, signedIn, loading) => {
    localStorage.setItem('hanzivocab.insight', JSON.stringify(saved))
    renderCard(signedIn, 10, loading)
    expect(screen.queryByText('Old note')).not.toBeInTheDocument()
    if (!signedIn) expect(localStorage.getItem('hanzivocab.insight')).toBeNull()
  })

  it('keeps its place while the first note of the week is written, unless none can be', async () => {
    renderCard()
    expect(screen.getByText("Preparing your tips for this week…")).toBeInTheDocument()
    expect(await screen.findByText('Fresh note')).toBeInTheDocument()
    expect(screen.queryByText("Preparing your tips for this week…")).not.toBeInTheDocument()
    cleanup()
    localStorage.clear()
    renderCard(true, 9)
    expect(screen.queryByText('Tips for this week')).not.toBeInTheDocument()
    cleanup()
    // Not signed in before here: nothing to wait for
    renderCard(false, 10, true)
    expect(screen.queryByText('Tips for this week')).not.toBeInTheDocument()
  })

  it('cuts a long note, and shows the rest on demand', async () => {
    const tall = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(200)
    try {
      renderCard()
      const note = await screen.findByText('Fresh note')
      expect(note).toHaveClass('line-clamp-3')
      await userEvent.click(screen.getByRole('button', { name: 'Show more' }))
      expect(note).not.toHaveClass('line-clamp-3')
      expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true')
    } finally {
      tall.mockRestore()
    }
  })

  it('tells a class member the teacher can see it', async () => {
    vi.mocked(classesApi.myClasses).mockResolvedValue([{ classId: 'c', name: 'N', teacherName: 'T', status: 'member', archived: false, courseIds: [] }])
    renderCard()

    expect(await screen.findByText('Written by AI from your study numbers. Your class teacher can see it too.')).toBeInTheDocument()
  })

  it('sends the summary once when eligible', async () => {
    renderCard()

    expect(await screen.findByText('Fresh note')).toBeInTheDocument()
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke).toHaveBeenCalledWith('learner-insight', { body: expect.objectContaining({ language: 'en', studied: 'zh', answers: 10, actions: ['quick_review'] }) })
  })

  it('with fewer than 10 answers only peeks, and shows a stored row', async () => {
    invoke.mockResolvedValue({ data: { text: 'Saved note', actions: [], week: weekOf(new Date()) }, error: null })
    renderCard(true, 9)

    expect(await screen.findByText('Saved note')).toBeInTheDocument()
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke).toHaveBeenCalledWith('learner-insight', { body: { peek: true, studied: 'zh' } })
  })

  it('renders nothing when a peek finds no row', async () => {
    invoke.mockResolvedValue({ data: { none: true }, error: null })
    renderCard(true, 9)

    await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(screen.queryByText('Tips for this week')).not.toBeInTheDocument())
  })

  it.each([
    ['a 502', { context: new Response('{}', { status: 502 }) }],
    ['a network error', { context: new TypeError('fetch failed') }],
  ])('after %s, only peeks for the rest of the day', async (_name, failure) => {
    invoke.mockResolvedValue({ data: null, error: Object.assign(new Error('failed'), failure) })
    renderCard()
    await vi.waitFor(() => expect(localStorage.getItem('hanzivocab.insightAttempt.u')).toBe(JSON.stringify(toDateKey(new Date()))))
    cleanup()

    invoke.mockClear()
    renderCard()
    await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(1))
    expect(invoke).toHaveBeenCalledWith('learner-insight', { body: { peek: true, studied: 'zh' } })
  })

  it('asks for the note of the language being studied, and does not show the other one', async () => {
    localStorage.setItem('hanzivocab.insight', JSON.stringify({ userId: 'u', week: weekOf(new Date()), text: 'Chinese note', actions: [] }))
    invoke.mockResolvedValue({ data: { none: true }, error: null })
    renderCard(true, 9, false, 'ko')
    await vi.waitFor(() => expect(invoke).toHaveBeenCalledWith('learner-insight', { body: { peek: true, studied: 'ko' } }))
    expect(screen.queryByText('Chinese note')).not.toBeInTheDocument()
  })

  it('sends the summary again the next day', async () => {
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    localStorage.setItem('hanzivocab.insightAttempt.u', JSON.stringify(toDateKey(yesterday)))
    renderCard()

    expect(await screen.findByText('Fresh note')).toBeInTheDocument()
    expect(invoke).toHaveBeenCalledWith('learner-insight', { body: expect.objectContaining({ answers: 10 }) })
  })

  it('does not mark an attempt on 409 (no AI was called)', async () => {
    invoke.mockResolvedValue({ data: null, error: Object.assign(new Error('409'), { context: new Response('{}', { status: 409 }) }) })
    renderCard()

    await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(1))
    await new Promise((r) => setTimeout(r, 20))
    expect(localStorage.getItem('hanzivocab.insightAttempt.u')).toBeNull()
    expect(screen.queryByText('Tips for this week')).not.toBeInTheDocument()
  })

  it('renders nothing when the call fails or the feature is disabled', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('409 disabled') })
    renderCard()

    await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(screen.queryByText('Tips for this week')).not.toBeInTheDocument())
  })

  it('makes no request without account config, or signed out', async () => {
    config.value = null
    renderCard()
    config.value = { url: 'u', publishableKey: 'k' }
    renderCard(false)

    await new Promise((r) => setTimeout(r, 20))
    expect(invoke).not.toHaveBeenCalled()
    expect(screen.queryByText('Tips for this week')).not.toBeInTheDocument()
  })

  it('calls once under StrictMode', async () => {
    // Wraps the whole root in <StrictMode> (a <StrictMode> inside the app's Suspense does not re-run effects)
    configure({ reactStrictMode: true })
    try {
      renderCard()
      expect(await screen.findByText('Fresh note')).toBeInTheDocument()
      await new Promise((r) => setTimeout(r, 20)) // a second call, if any, would be in flight by now
      expect(invoke).toHaveBeenCalledTimes(1)
    } finally {
      configure({ reactStrictMode: false })
    }
  })

  it('waits for the content to be ready, so the summary has the course', async () => {
    const lesson = { id: 'l1', title: { vi: 'Bài 1', en: 'Lesson 1' }, words: [], grammar: [], sentences: [], questions: [] }
    const course = { title: { vi: 'Khoá', en: 'Course' }, description: { vi: '' }, level: 1, chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [lesson] }] }
    content.state.value = { status: 'idle', courses: [] }
    renderCard()
    await vi.waitFor(() => expect(classesApi.myClasses).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(invoke).not.toHaveBeenCalled()

    act(() => content.set({ status: 'ready', courses: [{ contentId: 'x', slug: 'hsk1', course, retired: false }] }))

    await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(1))
    const body = invoke.mock.calls[0]![1].body
    expect(body.course).toMatchObject({ title: 'Course', next: 'Lesson 1' })
    expect(body.actions).toContain('next_lesson')
  })

  it('never points at a locked course', async () => {
    const lesson = { id: 'l1', title: { vi: 'Bài 1' }, words: [], grammar: [], sentences: [], questions: [] }
    const course = { title: { vi: 'Khoá' }, description: { vi: '' }, level: 1, chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [lesson] }] }
    content.state.value = {
      status: 'ready',
      courses: [
        { contentId: 'a', slug: 'first', course, retired: false },
        { contentId: 'x', slug: 'hsk1', course: { ...course, requires: 'first' }, retired: false },
      ],
    }
    invoke.mockResolvedValue({ data: { text: 'Fresh note', actions: ['next_lesson'], week: weekOf(new Date()) }, error: null })
    renderCard()

    expect(await screen.findByText('Fresh note')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(invoke.mock.calls[0]![1].body.course).toBeUndefined()
  })
})
