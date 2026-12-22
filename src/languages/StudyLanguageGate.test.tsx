import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../app/AppRoutes.tsx'
import { AccountContext, type AccountContextValue } from '../features/account/accountContext.ts'
import { loadCourseProgress, saveCourseProgress } from '../features/courses/progress.ts'
import { createEmptyProgress, recordAnswer } from '../features/progress/progress.ts'
import { useProgress } from '../features/progress/progressContext.ts'
import { loadProgress, saveProgress } from '../features/progress/storage.ts'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../features/settings/settings.ts'
import { createFakeFetch, jsonResponse } from '../test/fakeFetch.ts'
import { memoryStorage } from '../test/memoryStorage.ts'
import { renderWithProviders } from '../test/renderWithProviders.tsx'
import { StudyLanguageGate } from './StudyLanguageGate.tsx'
import { loadAccountLanguageNotice, saveAccountLanguageNotice } from './accountLanguage.ts'

const course = (title: string, id: string, language?: 'ko') => ({
  title: { vi: title },
  description: { vi: '' },
  level: 1,
  ...(language && { language }),
  chapters: [{ id: `c${id}`, title: { vi: 'C' }, lessons: [{ id, title: { vi: `Bài ${id}` }, words: language ? [] : ['word:你好'], ...(language && { vocab: [{ text: '사과', meaning: { vi: 'quả táo' } }] }), grammar: [], sentences: [], dialogue: null, questions: [] }] }],
})
const published = (...slugs: ('hsk1' | 'han1')[]) =>
  createFakeFetch([
    [/select=content_id,kind/, jsonResponse(slugs.map((slug) => ({ content_id: slug, kind: 'course', slug, version: 1 })))],
    [/select=content_id,data/, jsonResponse(slugs.map((slug) => ({ content_id: slug, data: slug === 'han1' ? course('Hàn 1', 'k1', 'ko') : course('HSK 1', 'l1') })))],
  ]).fetch

function open(path = '/', { storage = memoryStorage(), fetchFn = published('hsk1', 'han1'), account }: { storage?: ReturnType<typeof memoryStorage>; fetchFn?: typeof fetch; account?: Partial<AccountContextValue> } = {}) {
  const noop = () => Promise.resolve()
  const value: AccountContextValue = { enabled: true, loading: false, user: null, syncStatus: 'idle', signInWithGoogle: noop, sendEmailLink: noop, signOut: noop, ...account }
  const app = account ? <AccountContext value={value}><AppRoutes /></AccountContext> : <AppRoutes />
  renderWithProviders(app, { path, storage, fetchFn, contentConfig: { url: 'https://x.supabase.co', publishableKey: 'k' } })
  return storage
}
const chooser = () => screen.findByRole('heading', { name: 'Which language do you want to learn?' })
const studying = (studyLanguage: 'zh' | 'ko') => {
  const storage = memoryStorage()
  saveSettings({ ...DEFAULT_SETTINGS, studyLanguage }, storage)
  return storage
}

describe('a newcomer', () => {
  it.each(['/', '/courses', '/profile'])('chooses before %s, with nothing chosen for them', async (path) => {
    const user = userEvent.setup()
    const storage = open(path)
    await chooser()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Pick a language to continue' })).toBeDisabled()
    expect(loadSettings(storage).studyLanguage).toBeUndefined()

    await user.click(screen.getByRole('radio', { name: /Korean/ }))
    await user.click(screen.getByRole('button', { name: 'Start learning Korean' }))
    expect(await screen.findByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
    expect(loadSettings(storage).studyLanguage).toBe('ko')
  })

  it('chooses from the index while the courses are still on their way', async () => {
    const user = userEvent.setup()
    // The courses never arrive here
    const fetchFn = (async (input: RequestInfo | URL) =>
      /select=content_id,kind/.test(String(input))
        ? jsonResponse([{ content_id: 'hsk1', kind: 'course', slug: 'hsk1', version: 1, language: null }, { content_id: 'han1', kind: 'course', slug: 'han1', version: 1, language: 'ko' }])
        : new Promise<Response>(() => {})) as typeof fetch
    const storage = open('/', { fetchFn })
    await chooser()
    expect(screen.getAllByRole('radio')).toHaveLength(2)
    await user.click(screen.getByRole('radio', { name: /Chinese/ }))
    await user.click(screen.getByRole('button', { name: 'Start learning Chinese' }))
    expect(await screen.findByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
    expect(loadSettings(storage).studyLanguage).toBe('zh')
  })

  it('who studied already is not asked before the courses arrive', async () => {
    const storage = memoryStorage()
    saveProgress(recordAnswer(createEmptyProgress(), 'word:你好', true, new Date()), storage)
    const fetchFn = (async (input: RequestInfo | URL) =>
      /select=content_id,kind/.test(String(input))
        ? jsonResponse([{ content_id: 'hsk1', kind: 'course', slug: 'hsk1', version: 1 }, { content_id: 'han1', kind: 'course', slug: 'han1', version: 1, language: 'ko' }])
        : new Promise<Response>(() => {})) as typeof fetch
    open('/', { storage, fetchFn })
    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument())
    expect(screen.queryByRole('heading', { name: 'Which language do you want to learn?' })).not.toBeInTheDocument()
  })

  it('is not asked with courses in one language only', async () => {
    const storage = open('/', { fetchFn: published('han1') })
    expect(await screen.findByRole('heading', { name: 'Start learning Korean' })).toBeInTheDocument()
    // Not saved: they choose once there is a choice
    expect(loadSettings(storage).studyLanguage).toBeUndefined()
  })

  it.each([
    ['Korean', 'Hàn 1'],
    ['Chinese', 'Home'],
  ])('who opened a Korean course and picks %s lands on %s', async (language, heading) => {
    const user = userEvent.setup()
    open('/courses/han1')
    await chooser()
    expect(screen.getByText('You opened a Korean course.')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: new RegExp(language) }))
    await user.click(screen.getByRole('button', { name: `Start learning ${language}` }))
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
    expect(screen.getByTestId('toast').textContent !== '').toBe(language === 'Chinese')
  })

  it('can sign in instead, and is not asked before the account has synced', async () => {
    open('/', { account: {} })
    await chooser()
    await userEvent.click(screen.getByRole('button', { name: 'Already have an account? Sign in' }))
    expect(screen.getByRole('heading', { name: 'Account' })).toBeInTheDocument()
  })

  it('signed in, waits for the first sync', async () => {
    open('/', { account: { user: { id: 'u', email: null }, syncStatus: 'syncing' } })
    await act(() => new Promise((done) => setTimeout(done, 50)))
    expect(screen.queryByRole('heading', { name: /Which language/ })).not.toBeInTheDocument()
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0)
  })
})

it('who already studied keeps their language, and is told where to change it', async () => {
  const storage = memoryStorage()
  saveProgress(recordAnswer(createEmptyProgress(), 'word:你好', true, new Date()), storage)
  open('/', { storage })
  expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument()
  expect(await within(screen.getByTestId('toast')).findByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/profile')
  expect(loadSettings(storage).studyLanguage).toBe('zh')
})

it('a newcomer\'s first answer, with one language on offer, does not redraw the lesson', async () => {
  let mounts = 0
  function Lesson() {
    const { recordAnswer: record } = useProgress()
    useEffect(() => {
      mounts++
    }, [])
    return <button onClick={() => record('word:你好', true)}>lesson</button>
  }
  const storage = memoryStorage()
  renderWithProviders(<StudyLanguageGate><Lesson /></StudyLanguageGate>, { storage, fetchFn: published('hsk1'), contentConfig: { url: 'https://x.supabase.co', publishableKey: 'k' } })
  await userEvent.click(await screen.findByRole('button', { name: 'lesson' }))
  await waitFor(() => expect(loadSettings(storage).studyLanguage).toBe('zh'))
  expect(mounts).toBe(1)
})

describe('switching', () => {
  it('changes nothing until confirmed, then goes Home in the other language and keeps the progress', async () => {
    const user = userEvent.setup()
    const storage = studying('zh')
    const current = { lessonId: 'l1~v1', step: 1, seed: 1, fingerprint: 'x', firstTry: { correct: 0, graded: 0 }, updatedAt: '2026-12-01T00:00:00.000Z' }
    saveCourseProgress({ hsk1: { lessons: {}, current } }, storage)
    saveProgress(recordAnswer(createEmptyProgress(), 'word:你好', true, new Date()), storage)
    const before = [loadProgress(storage), loadCourseProgress(storage)]
    open('/profile', { storage })
    // Off until the courses arrive
    await waitFor(() => expect(screen.getByRole('button', { name: 'Change study language' })).toBeEnabled())
    const opener = screen.getByRole('button', { name: 'Change study language' })

    await user.click(opener)
    const stay = screen.getByRole('button', { name: 'Keep learning Chinese' })
    expect(stay).toHaveFocus()
    expect(screen.getByText(/halfway/)).toBeInTheDocument()
    await user.tab()
    await user.tab()
    expect(stay).toHaveFocus() // Tab stays inside
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
    expect(loadSettings(storage).studyLanguage).toBe('zh')

    await user.click(opener)
    await user.click(screen.getByRole('button', { name: 'Switch to Korean' }))
    expect(await screen.findByRole('heading', { name: 'Start learning Korean' })).toBeInTheDocument()
    expect(screen.getByTestId('toast')).toHaveTextContent('Now learning Korean. Your Chinese progress is kept.')
    expect(loadSettings(storage)).toMatchObject({ studyLanguage: 'ko', uiLanguage: DEFAULT_SETTINGS.uiLanguage, meaningLanguage: DEFAULT_SETTINGS.meaningLanguage })
    expect([loadProgress(storage), loadCourseProgress(storage)]).toEqual(before)

    await user.click(screen.getByRole('button', { name: 'Studying: Korean' }))
    await user.click(screen.getByRole('button', { name: 'Switch to Chinese' }))
    expect(await screen.findByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/courses/hsk1/lessons/l1~v1')
  })

  it('is off, with the reason, when the other language has no course', async () => {
    open('/settings/studyLanguage', { storage: studying('zh'), fetchFn: published('hsk1') })
    expect(await screen.findByRole('button', { name: 'Change study language' })).toBeDisabled()
    expect(screen.getByText('There are no Korean courses yet.')).toBeInTheDocument()
  })
})

describe('after signing in', () => {
  it('asks when the account and the device study different languages, and keeps the answer', async () => {
    const storage = studying('zh') // the account's, already merged
    saveAccountLanguageNotice({ account: 'zh', device: 'ko' }, storage)
    open('/', { storage })
    expect(await screen.findByRole('dialog', { name: 'Which language do you want to go on with?' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: 'Go on with Korean' }))
    expect(loadSettings(storage).studyLanguage).toBe('ko')
    expect(loadAccountLanguageNotice(storage)).toBeNull()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('only says the language when the device had chosen none', async () => {
    const storage = studying('ko')
    saveAccountLanguageNotice({ account: 'ko' }, storage)
    open('/', { storage })
    expect(await screen.findByText('This account is learning Korean.')).toBeInTheDocument()
    expect(loadAccountLanguageNotice(storage)).toBeNull()
  })
})
