import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { canRecord } from '../../features/speech/recorder.ts'
import { AppRoutes } from '../../app/AppRoutes.tsx'
import { saveCourseProgress } from '../../features/courses/progress.ts'
import { createFakeFetch, jsonResponse } from '../../test/fakeFetch.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'

vi.mock('../../features/speech/recorder.ts', () => ({ canRecord: vi.fn(() => false) }))

const config = { url: 'https://x.supabase.co', publishableKey: 'k' }
const sentence = { words: [{ text: '你好' }], translation: { vi: 'Xin chào' } }
const questions = Array.from({ length: 6 }, () => ({ prompt: { vi: 'Hỏi' }, options: [{ vi: 'Đúng' }, { vi: 'Sai' }], answer: 0 }))
const dialogue = { title: sentence, level: null, tags: [], paragraphs: [{ sentences: [sentence, sentence] }, { sentences: [sentence] }], questions: [], vocabulary: [] }
const course = {
  title: { vi: 'Khoá K' },
  description: { vi: '' },
  level: 1,
  chapters: [
    {
      id: 'c1',
      title: { vi: 'Chương' },
      lessons: [
        {
          id: 'l1',
          title: { vi: 'Bài một' },
          words: Array.from('一二三四五六七八九十', (h) => `word:${h}`),
          grammar: ['le-completed'],
          sentences: [sentence],
          dialogue,
          questions,
        },
        { id: 'l2', title: { vi: 'Bài hai' }, words: ['word:你好', 'word:再见', 'word:Hi'], grammar: [], sentences: [], dialogue, questions },
      ],
    },
  ],
}
const fetchFn = createFakeFetch([
  [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'k', version: 1 }])],
  [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: course }])],
]).fetch
const done = (...ids: string[]) => ({
  lessons: Object.fromEntries(ids.map((id) => [id, { status: 'done' as const, score: id === 'l1~v1' ? 0.88 : 1, at: '2026-01-01T00:00:00.000Z' }])),
})
const open = (path: string, storage = memoryStorage()) => renderWithProviders(<AppRoutes />, { path, storage, contentConfig: config, fetchFn })

describe('Lesson page', () => {
  it('hides the optional speaking part when the device cannot record', async () => {
    open('/courses/k/lessons/l1')
    await screen.findByText('0/5 parts')
    expect(screen.queryByText('Luyện nói')).not.toBeInTheDocument()
  })

  it('shows the speaking part when it can record, without counting it', async () => {
    vi.mocked(canRecord).mockReturnValueOnce(true).mockReturnValue(true)
    open('/courses/k/lessons/l1')
    expect(await screen.findByRole('link', { name: 'Luyện nói, not started, optional, 1 sentences · 1 min' })).toBeInTheDocument()
    expect(screen.getByText('0/5 parts')).toBeInTheDocument()
    vi.mocked(canRecord).mockReturnValue(false)
  })

  it('the progress bar is labelled as the lesson progress', async () => {
    open('/courses/k/lessons/l1')
    expect(await screen.findByRole('progressbar', { name: 'Lesson progress' })).toBeInTheDocument()
  })

  it('lists the parts with the required count', async () => {
    open('/courses/k/lessons/l1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Lesson 1 · Bài một' })).toBeInTheDocument()
    // The first part is the current one, the others not started; each with its count
    expect(screen.getByRole('link', { name: /^Từ vựng 1, in progress, .*, 5 words · 5 min$/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Từ vựng 2, not started, .*, 5 words · 5 min$/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Ngữ pháp, not started/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Bài khoá, not started, Dialogue, 3 sentences · 2 min' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Kiểm tra, not started, .*10 sentences · 5 min$/ })).toBeInTheDocument()
    expect(screen.getByText('0/5 parts')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Khoá K' })).toHaveAttribute('href', '/courses/k')
    expect(screen.getByText('一, 二, 三, 四, 五')).toBeInTheDocument()
    // 10 words + 3 dialogue lines × 0.5 + 10 review questions × 0.5 = 16.5 → 20; grammar note unpublished
    expect(screen.getByText('About 20 min · 5 parts')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'In this lesson' })).toBeInTheDocument()
    // Writing practice comes after the list of parts
    const list = screen.getByRole('list', { name: 'In this lesson' })
    const writing = screen.getByRole('link', { name: /Practice writing/ })
    expect(list.compareDocumentPosition(writing) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows a done part with its score and continues at the first unfinished part', async () => {
    const storage = memoryStorage()
    saveCourseProgress({ k: done('l1~v1') }, storage)
    open('/courses/k/lessons/l1', storage)
    expect(await screen.findByRole('link', { name: /^Từ vựng 1, Done, .*88%$/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Từ vựng 2, in progress/ })).toBeInTheDocument()
    expect(screen.getByText('1/5 parts')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue: Từ vựng 2' })).toHaveAttribute('href', '/courses/k/lessons/l1~v2')
  })

  it('shows the lecture first, with its block count, and continues at it', async () => {
    const say = { type: 'say', text: { vi: 'Xin chào' }, examples: [] }
    const lecture = { ...course, chapters: [{ ...course.chapters[0]!, lessons: [{ ...course.chapters[0]!.lessons[0]!, lecture: [say, say, say] }] }] }
    renderWithProviders(<AppRoutes />, {
      path: '/courses/k/lessons/l1',
      storage: memoryStorage(),
      contentConfig: config,
      fetchFn: createFakeFetch([
        [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'k', version: 1 }])],
        [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: lecture }])],
      ]).fetch,
    })
    expect(await screen.findByRole('link', { name: /^Bài giảng, in progress, A short talk before you practise, 3 parts · 3 min$/ })).toBeInTheDocument()
    expect(screen.getByText('0/5 parts')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start: Bài giảng' })).toHaveAttribute('href', '/courses/k/lessons/l1~l')
  })

  it('a locked lesson says so and has no part links', async () => {
    open('/courses/k/lessons/l2')
    expect(await screen.findByText('Finish the previous lesson to open this one.')).toBeInTheDocument()
    expect(screen.getByText('Bài khoá')).toBeInTheDocument()
    expect(screen.queryAllByRole('link', { name: /not started|in progress/ })).toHaveLength(0)
    expect(screen.getAllByRole('group', { name: /, Locked/ }).length).toBeGreaterThan(0)
  })

  it('offers writing practice for the lesson, open or locked, with the count of writable words', async () => {
    open('/courses/k/lessons/l1')
    expect(await screen.findByRole('link', { name: 'Practice writing this lesson (10 words)' })).toHaveAttribute(
      'href',
      '/study/practice?focus=writing&course=k&lesson=l1',
    )
  })

  it('offers writing practice on a locked lesson too', async () => {
    open('/courses/k/lessons/l2')
    expect(await screen.findByText('Finish the previous lesson to open this one.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Practice writing this lesson (2 words)' })).toHaveAttribute(
      'href',
      '/study/practice?focus=writing&course=k&lesson=l2',
    )
    expect(screen.queryAllByRole('link', { name: /not started/ })).toHaveLength(0)
  })

  it('has no writing practice link when no word is writable', async () => {
    const none = { ...course, chapters: [{ ...course.chapters[0]!, lessons: [{ ...course.chapters[0]!.lessons[0]!, words: ['word:Hi'] }] }] }
    renderWithProviders(<AppRoutes />, {
      path: '/courses/k/lessons/l1',
      storage: memoryStorage(),
      contentConfig: config,
      fetchFn: createFakeFetch([
        [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'k', version: 1 }])],
        [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: none }])],
      ]).fetch,
    })
    await screen.findByRole('progressbar', { name: 'Lesson progress' })
    expect(screen.queryByRole('link', { name: /Practice writing/ })).not.toBeInTheDocument()
  })

  it('an unknown lesson is not found', async () => {
    open('/courses/k/lessons/zz')
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
  })

  it('the course page node links to the lesson page', async () => {
    open('/courses/k')
    expect(await screen.findByRole('link', { name: /Bài một/ })).toHaveAttribute('href', '/courses/k/lessons/l1')
  })

  it('old progress (l1~1, l1~2) shows lesson 1 done and lesson 2 open', async () => {
    const storage = memoryStorage()
    saveCourseProgress({ k: done('l1~1', 'l1~2') }, storage)
    open('/courses/k', storage)
    expect(await screen.findByRole('link', { name: /Bài một/ })).toHaveTextContent('Done')
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/courses/k/lessons/l2~v1')
    expect(screen.getAllByText('1/2 lessons')).toHaveLength(2) // course and its only chapter
  })

  it('finishing the last required part offers the next lesson', async () => {
    const storage = memoryStorage()
    saveCourseProgress({ k: done('l1~v1', 'l1~v2', 'l1~g', 'l1~t') }, storage)
    open('/courses/k/lessons/l1~d', storage)
    const user = userEvent.setup()
    // dialogue of 3 lines, then its questions: Continue / Đúng and Check until the summary
    for (let i = 0; i < 40 && !screen.queryByRole('button', { name: 'Next part' }); i++) {
      const b = await screen.findByRole('button', { name: /^(Continue|Skip the dialogue|Đúng|Next part)$/ })
      if (b.textContent !== 'Next part') await user.click(b)
      if (b.textContent.endsWith('Đúng')) await user.click(screen.getByRole('button', { name: 'Check' }))
    }
    await user.click(await screen.findByRole('button', { name: 'Next part' }))
    // Its questions counted for the day: the check-in comes first
    expect(await screen.findByRole('heading', { name: 'Checked in!' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Lesson 2 · Bài hai' })).toBeInTheDocument()
  })
})
