import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../app/AppRoutes.tsx'
import { markCheckInShown } from '../../features/progress/checkIn.ts'
import { saveCourseProgress } from '../../features/courses/progress.ts'
import { questionKey } from '../../features/progress/mistakes.ts'
import { createEmptyProgress, recordAnswer } from '../../features/progress/progress.ts'
import { loadProgress, saveProgress } from '../../features/progress/storage.ts'
import type { Mistake } from '../../features/progress/types.ts'
import { toDateKey } from '../../lib/dates.ts'
import { createFakeFetch, jsonResponse } from '../../test/fakeFetch.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'

const ask = { type: 'ask', question: { prompt: { vi: 'Thanh mấy?' }, options: [{ vi: 'Thanh 3' }, { vi: 'Thanh 4' }], answer: 0 }, explain: { vi: 'x' } }
const course = {
  title: { vi: 'Khoá 1' }, description: { vi: '' }, level: 1,
  chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [{ id: 'l1', title: { vi: 'Bài một' }, words: ['word:学生'], grammar: [], dialogue: null, questions: [], lecture: [ask],
    sentences: [{ words: [{ text: '我', pinyin: 'wǒ' }, { text: '是', pinyin: 'shì' }, { text: '学生', pinyin: 'xué shēng' }], blank: 1, translation: { vi: 'Tôi là học sinh' } }] }] }],
}
const { fetch: fetchFn } = createFakeFetch([
  [/select=content_id,kind/, jsonResponse([{ content_id: 'a', kind: 'course', slug: 'k1', version: 1 }])],
  [/select=content_id,data/, jsonResponse([{ content_id: 'a', data: course }])],
])
const missed = (wrong: number, rest: Partial<Mistake> = {}): Mistake => ({ wrong, wrongAt: '2026-12-01T00:00:00.000Z', changedAt: '2026-12-01T00:00:00.000Z', ...rest })
const inLesson = (kind: string, text: string) => questionKey({ kind, text, course: 'k1', lesson: 'l1' })
const blank = inLesson('fill-blank', '我＿学生\n是')
const lecture = inLesson('lecture-ask', 'Thanh mấy?\n\nThanh 3')

function open(path: string, mistakes: Record<string, Mistake>, words = false) {
  const storage = memoryStorage()
  let progress = { ...createEmptyProgress(), mistakes }
  if (words) for (let i = 0; i < 4; i++) progress = recordAnswer(progress, 'word:学生', false, new Date('2026-12-01'))
  saveProgress(progress, storage)
  saveCourseProgress({ k1: { lessons: {} } }, storage)
  renderWithProviders(<AppRoutes />, { path, storage, fetchFn, contentConfig: { url: 'https://x.supabase.co', publishableKey: 'k' } })
  return storage
}

describe('the book of mistakes', () => {
  it('lists each question with its answer, how often it was missed and its lesson, the most missed first', async () => {
    open('/study/mistakes', {
      [lecture]: missed(1, { rightOn: '2026-12-02' }),
      [blank]: missed(3),
      [inLesson('fill-blank', 'câu đã xoá\nx')]: missed(9),
      [inLesson('sentence-order', '我是学生')]: missed(2, { left: true }),
    })
    const list = within(await screen.findByRole('region', { name: 'Lesson questions (2)' }))
    const [first, second] = list.getAllByRole('listitem')
    expect(first).toHaveTextContent('Fill in the blankMissed 3 times')
    expect(first).toHaveTextContent('我＿学生')
    expect(first).toHaveTextContent('Correct answer: 是')
    expect(within(first!).getByRole('link', { name: 'Bài một' })).toHaveAttribute('href', '/courses/k1/lessons/l1')
    expect(second).toHaveTextContent('Missed once')
    expect(second).toHaveTextContent('Right once. One more day')
    expect(list.getByRole('link', { name: 'Review them now' })).toHaveAttribute('href', '/study/practice?focus=mistakes')
  })

  it('lists the words missed most, and says when there is nothing', async () => {
    open('/study/mistakes', {}, true)
    const words = within(await screen.findByRole('region', { name: 'Difficult words (1)' }))
    expect(words.getByRole('listitem')).toHaveTextContent('Missed 4 of 4')
  })

  it('is empty at first', async () => {
    open('/study/mistakes', {})
    expect(await screen.findByText(/No mistakes yet/)).toBeInTheDocument()
  })

  it('with everything right today there is nothing to review until another day', async () => {
    open('/study/mistakes', { [blank]: missed(1, { rightOn: toDateKey(new Date()) }) })
    expect(await screen.findByText(/Done for today/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Review them now' })).not.toBeInTheDocument()
  })

  it('reviews only its questions, though words are due too, and then leads on to the next lesson', async () => {
    markCheckInShown(new Date())
    const user = userEvent.setup()
    const storage = open('/study/practice?focus=mistakes', { [lecture]: missed(1) }, true)
    expect(await screen.findByText('Card 1 of 1')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Thanh 3' }))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('heading', { name: 'Session complete' })).toBeInTheDocument()
    await waitFor(() => expect(Object.values(loadProgress(storage).mistakes)[0]?.rightOn).toBe(toDateKey(new Date())))
    await user.click(screen.getByRole('button', { name: /^Next: Bài một/ }))
    expect(await screen.findByText(/ · Step 1 of /)).toBeInTheDocument()
  })

  it('a word reviewed shows a sentence of its lesson, only once the answer is known', async () => {
    const user = userEvent.setup()
    open('/study/practice?type=flashcard', {}, true)
    const reveal = await screen.findByRole('button', { name: 'Show answer' })
    expect(screen.queryByRole('region', { name: 'Example' })).not.toBeInTheDocument()
    await user.click(reveal)
    expect(screen.getByRole('region', { name: 'Example' })).toHaveTextContent('Tôi là học sinh')
  })
})
