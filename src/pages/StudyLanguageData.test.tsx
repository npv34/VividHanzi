import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../app/AppRoutes.tsx'
import type { MyClass } from '../features/classes/classesApi.ts'
import { useMyClasses } from '../features/classes/useMyClasses.ts'
import { saveCourseProgress, type CourseProgress } from '../features/courses/progress.ts'
import { markCheckInShown } from '../features/progress/checkIn.ts'
import { questionKey } from '../features/progress/mistakes.ts'
import { createEmptyProgress, recordAnswer, recordWritingAnswer } from '../features/progress/progress.ts'
import { saveProgress } from '../features/progress/storage.ts'
import { DEFAULT_SETTINGS, saveSettings } from '../features/settings/settings.ts'
import type { LanguageCode } from '../languages/index.ts'
import { createFakeFetch, jsonResponse } from '../test/fakeFetch.ts'
import { memoryStorage } from '../test/memoryStorage.ts'
import { renderWithProviders } from '../test/renderWithProviders.tsx'

vi.mock('../features/classes/useMyClasses.ts', async (original) => ({ ...(await original<typeof import('../features/classes/useMyClasses.ts')>()), useMyClasses: vi.fn() }))

// It draws with colors jsdom can't resolve
vi.mock('hanzi-writer', () => ({ default: { create: () => new Proxy({}, { get: () => () => Promise.resolve() }) } }))

/** One learner with data in both languages: whichever is studied, nothing of the other may show. */
const lecture = (prompt: string) => [{ type: 'ask', question: { prompt: { vi: prompt }, options: [{ vi: 'Đúng' }, { vi: 'Sai' }], answer: 0 } }]
const course = (title: string, id: string, language?: 'ko', extra = {}) => ({
  title: { vi: title }, description: { vi: '' }, level: 1, ...(language && { language }), ...extra,
  chapters: [{ id: `c-${id}`, title: { vi: `Chương ${title}` }, lessons: [{
    id, title: { vi: `Bài ${title}` }, words: language ? [] : ['word:你好', 'word:谢谢'], grammar: [], sentences: [], dialogue: null, questions: [], lecture: lecture(`Hỏi ${title}`),
    ...(language && { vocab: [{ text: '사과', meaning: { vi: 'quả táo' } }, { text: '우유', meaning: { vi: 'sữa' } }] }),
  }] }],
})
const COURSES: Record<string, ReturnType<typeof course>> = {
  'nhap-mon-zh': course('Nhập môn Trung', 'iz', undefined, { intro: true, level: null }),
  hsk1: course('Trung Một', 'z1'),
  'nhap-mon-ko': course('Nhập môn Hàn', 'ik', 'ko', { intro: true, level: null }),
  han1: course('Hàn Một', 'k1', 'ko'),
}
const { fetch: fetchFn } = createFakeFetch([
  [/select=content_id,kind/, jsonResponse(Object.keys(COURSES).map((slug) => ({ content_id: slug, kind: 'course', slug, version: 1 })))],
  [/select=content_id,data/, jsonResponse(Object.entries(COURSES).map(([slug, data]) => ({ content_id: slug, data })))],
])
const klass: MyClass = { classId: 'a', name: 'Lớp A', teacherName: 'T', status: 'member', archived: false, courseIds: ['hsk1', 'han1'] }

const OTHER = { zh: /[가-힣]|Hàn Một|Nhập môn Hàn/, ko: /\p{Script=Han}|Trung Một|Nhập môn Trung|HSK/u }
const now = new Date()
const at = now.toISOString()
const done = (id: string) => ({ lessons: { [id]: { status: 'done' as const, score: 1, at } } })

function progressOfBoth() {
  let progress = createEmptyProgress()
  // Each language has a word missed often, one known well enough to write, and one written wrong
  for (const [id, answers] of [['word:你好', [false, false, false, true]], ['word:谢谢', [false, true]], ['word:사과', [true, true, true, false]], ['word:우유', [true]]] as const) {
    for (const correct of answers) progress = recordAnswer(progress, id, correct, now)
  }
  progress = recordWritingAnswer(progress, 'word:谢谢', false, new Date(now.getTime() - 864e5))
  progress = recordWritingAnswer(progress, 'word:우유', false, new Date(now.getTime() - 864e5))
  const mistake = { wrong: 1, wrongAt: at, changedAt: at }
  const ask = (slug: string, lesson: string) => questionKey({ kind: 'lecture-ask', text: `Hỏi ${COURSES[slug]!.title.vi}\n\nĐúng`, course: slug, lesson })
  return { ...progress, mistakes: { [ask('hsk1', 'z1')]: mistake, [ask('han1', 'k1')]: mistake } }
}

function open(path: string, code: LanguageCode, { progress = progressOfBoth(), courses = {} }: { progress?: ReturnType<typeof createEmptyProgress>; courses?: CourseProgress } = {}) {
  const storage = memoryStorage()
  saveSettings({ ...DEFAULT_SETTINGS, studyLanguage: code, meaningLanguage: 'vi' }, storage)
  saveProgress(progress, storage)
  saveCourseProgress(courses, storage)
  return renderWithProviders(<AppRoutes />, { path, storage, fetchFn, contentConfig: { url: 'https://x.supabase.co', publishableKey: 'k' } })
}
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)))
const bothStarted = { hsk1: done('z1~b'), han1: done('k1~b') }

beforeEach(() => {
  markCheckInShown(now)
  vi.mocked(useMyClasses).mockReturnValue({ classes: [klass], error: null, loading: false, reload: vi.fn() })
})

describe.each(['zh', 'ko'] as const)('studying %s', (code) => {
  it.each(['/', '/courses', '/study', '/study/mistakes', '/profile', '/profile/stats', '/streak', '/settings', '/settings/study',
    '/study/practice?focus=review', '/study/practice?focus=mistakes', '/study/practice?focus=difficult', '/study/practice?focus=writing',
    '/study/practice?focus=writing-mistakes', '/study/practice?focus=listening', '/study/practice?type=flashcard'])('%s shows nothing of the other language', async (path) => {
    open(path, code, { courses: bothStarted })
    await settle()
    await waitFor(() => expect(screen.queryByText(/Loading/)).not.toBeInTheDocument())
    expect(document.body.textContent).not.toMatch(OTHER[code])
  })

  it('writing practice takes the words of this language only', async () => {
    open('/study/practice?focus=writing', code)
    // One each: 谢谢 (你好 is not in the bundled dictionary), 우유. Mixed, there would be two
    expect(await screen.findByText('Card 1 of 1')).toBeInTheDocument()
  })

  it('counts the answers of this language, and the streak of both', async () => {
    open('/profile', code)
    const stat = (label: string) => screen.getByText(label, { selector: 'dt' }).closest('div')!
    await waitFor(() => expect(within(stat('Questions answered')).getByText(code === 'zh' ? '7' : '6')).toBeInTheDocument())
    expect(within(stat('Day streak')).getByText('2')).toBeInTheDocument()
    if (code === 'ko') expect(stat('Words mastered')).toHaveTextContent('of 2')
  })

  it('statistics: accuracy and the chart are of this language', async () => {
    open('/profile/stats', code)
    // Chinese 2 of 7, Korean 4 of 6, with the writing
    expect((await screen.findByText('Accuracy', { selector: 'dt' })).closest('div')).toHaveTextContent(code === 'zh' ? '29%' : '67%')
    expect(screen.getByText('Longest streak').closest('div')).toHaveTextContent('2 days')
  })

  it('before any progress suggests the class course of this language', async () => {
    open('/', code, { progress: createEmptyProgress() })
    expect(await screen.findByRole('link', { name: 'Continue' })).toHaveAttribute('href', code === 'zh' ? '/courses/hsk1/lessons/z1~l' : '/courses/han1/lessons/k1~l')
  })

  it('after the intro goes on to a course of this language', async () => {
    vi.mocked(useMyClasses).mockReturnValue({ classes: [], error: null, loading: false, reload: vi.fn() })
    const [slug, id] = code === 'zh' ? ['nhap-mon-zh', 'iz'] : ['nhap-mon-ko', 'ik']
    // Everything but the lecture, which is optional here
    open(`/courses/${slug}/lessons/${id}~l`, code, { progress: createEmptyProgress(), courses: { [slug]: { lessons: Object.fromEntries(['v1', 't', 's', 'b'].map((part) => [`${id}~${part}`, { status: 'done' as const, score: 1, at }])) } } })
    fireEvent.click(await screen.findByRole('button', { name: 'Đúng' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('button', { name: code === 'zh' ? 'Go to Trung Một' : 'Go to Hàn Một' })).toBeInTheDocument()
  })

  it('says the class has courses of the other language, and offers to switch', async () => {
    open('/courses', code)
    expect(await screen.findByText(`Your class also has ${code === 'zh' ? 'Korean' : 'Chinese'} courses.`)).toBeInTheDocument()
  })
})
