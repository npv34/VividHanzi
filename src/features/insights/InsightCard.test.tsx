import { useSyncExternalStore } from 'react'
import { act, configure, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountContext } from '../account/accountContext.ts'
import * as classesApi from '../classes/classesApi.ts'
import { createEmptyProgress, recordAnswer } from '../progress/progress.ts'
import { saveCourseProgress } from '../courses/progress.ts'
import { saveProgress } from '../progress/storage.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { InsightCard } from './InsightCard.tsx'
import { weekOf } from './summary.ts'

const config = vi.hoisted(() => ({ value: { url: 'u', publishableKey: 'k' } as { url: string; publishableKey: string } | null }))
const invoke = vi.hoisted(() => vi.fn())
const rows = vi.hoisted(() => ({ value: [] as unknown[] }))
vi.mock('../account/supabase.ts', async (original) => ({
  ...(await original<typeof import('../account/supabase.ts')>()),
  getSupabaseConfig: () => config.value,
  loadSupabaseClient: () =>
    Promise.resolve({
      from: () => ({ select: () => ({ order: () => ({ limit: () => Promise.resolve({ data: rows.value, error: null }) }) }) }),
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
function renderCard(signedIn = true, answered = 10) {
  const storage = memoryStorage()
  saveCourseProgress({ hsk1: { lessons: {} } }, storage)
  let progress = createEmptyProgress()
  for (let i = 0; i < answered; i++) progress = recordAnswer(progress, 'word:你好', true, new Date())
  saveProgress(progress, storage)
  renderWithProviders(
    <AccountContext value={{ enabled: true, loading: false, user: signedIn ? { id: 'u', email: null } : null, syncStatus: 'idle', signInWithGoogle: noop, sendEmailLink: noop, signOut: noop }}>
      <InsightCard />
    </AccountContext>,
    { storage },
  )
}

beforeEach(() => {
  content.state.value = { status: 'ready', courses: [] }
  config.value = { url: 'u', publishableKey: 'k' }
  rows.value = []
  invoke.mockReset().mockResolvedValue({ data: { text: 'Fresh note', actions: ['quick_review'], week: weekOf(new Date()) }, error: null })
  vi.mocked(classesApi.myClasses).mockReset().mockResolvedValue([])
})

describe('InsightCard', () => {
  it('shows this week\'s row with its buttons and the disclaimer, without calling the function', async () => {
    rows.value = [{ text: 'Saved note', actions: ['quick_review', 'difficult', 'bogus'], week: weekOf(new Date()) }]
    renderCard()

    expect(await screen.findByText('Saved note')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Quick review' })).toHaveAttribute('href', '/study/practice?focus=review')
    expect(screen.getByRole('link', { name: 'Difficult words' })).toHaveAttribute('href', '/study/practice?focus=difficult')
    expect(screen.getByText('Written by AI from your study numbers.')).toBeInTheDocument()
    expect(invoke).not.toHaveBeenCalled()
  })

  it('tells a class member the teacher can see it', async () => {
    vi.mocked(classesApi.myClasses).mockResolvedValue([{ classId: 'c', name: 'N', teacherName: 'T', status: 'member', archived: false, courseIds: [] }])
    rows.value = [{ text: 'Saved note', actions: [], week: weekOf(new Date()) }]
    renderCard()

    expect(await screen.findByText('Written by AI from your study numbers. Your class teacher can see it too.')).toBeInTheDocument()
    expect(invoke).not.toHaveBeenCalled()
  })

  it('asks the function once when there is no row for this week', async () => {
    rows.value = [{ text: 'Last week', actions: [], week: '2020-01-06' }]
    renderCard()

    expect(await screen.findByText('Fresh note')).toBeInTheDocument()
    expect(screen.queryByText('Last week')).not.toBeInTheDocument()
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke).toHaveBeenCalledWith('learner-insight', { body: expect.objectContaining({ language: 'en', answers: 10, actions: ['quick_review'] }) })
  })

  it('does not call with fewer than 10 answers', async () => {
    renderCard(true, 9)
    await vi.waitFor(() => expect(classesApi.myClasses).toHaveBeenCalled())
    expect(invoke).not.toHaveBeenCalled()
    expect(screen.queryByText("This week's note")).not.toBeInTheDocument()
  })

  it('renders nothing when the call fails or the feature is disabled', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('409 disabled') })
    renderCard()

    await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(1))
    expect(screen.queryByText("This week's note")).not.toBeInTheDocument()
  })

  it('makes no request without account config, or signed out', async () => {
    config.value = null
    renderCard()
    config.value = { url: 'u', publishableKey: 'k' }
    renderCard(false)

    await new Promise((r) => setTimeout(r, 20))
    expect(invoke).not.toHaveBeenCalled()
    expect(screen.queryByText("This week's note")).not.toBeInTheDocument()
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
})
