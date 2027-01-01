import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { AppRoutes } from '../../app/AppRoutes.tsx'
import { emptyReading } from '../../features/content/reading.ts'
import { saveCourseProgress } from '../../features/courses/progress.ts'
import { markCheckInShown } from '../../features/progress/checkIn.ts'
import { createFakeFetch, jsonResponse } from '../../test/fakeFetch.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'

const lesson = (id: string) => ({
  id, title: { vi: `Bài ${id}` }, words: [], grammar: [], sentences: [], dialogue: emptyReading(),
  questions: Array.from({ length: 5 }, () => ({ prompt: { vi: 'Hỏi' }, options: [{ vi: 'Đúng' }, { vi: 'Sai' }], answer: 0 })),
})
const course = {
  title: { vi: 'Khoá HSK 1' }, description: { vi: '' }, level: 1,
  chapters: [
    { id: 'c1', title: { vi: 'Chương một' }, lessons: [lesson('l1'), lesson('l2')] },
    { id: 'c2', title: { vi: 'Chương hai' }, lessons: [lesson('l3')] },
  ],
}
const fetchFn = createFakeFetch([
  [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'hsk1', version: 1 }])],
  [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: course }])],
]).fetch

/** Takes the test of a lesson with these parts done before, to its summary. */
async function finish(part: string, done: string[], option = 'Đúng') {
  const storage = memoryStorage()
  saveCourseProgress({ hsk1: { lessons: Object.fromEntries(done.map((id) => [id, { status: 'done' as const, score: 1, at: '2026-01-01T00:00:00.000Z' }])) } }, storage)
  renderWithProviders(<AppRoutes />, { path: `/courses/hsk1/lessons/${part}`, storage, contentConfig: { url: 'https://x.supabase.co', publishableKey: 'k' }, fetchFn })
  const user = userEvent.setup()
  for (;;) {
    const button = await waitFor(() => {
      if (screen.queryByRole('button', { name: 'Back to course' })) return null
      const check = screen.queryByRole<HTMLButtonElement>('button', { name: 'Check' })
      const found = screen.queryByRole('button', { name: 'Continue' }) ?? (check && !check.disabled ? check : null) ?? screen.queryByRole('button', { name: option })
      if (!found) throw new Error('waiting')
      return found
    })
    if (!button) return
    await user.click(button)
  }
}

beforeEach(() => markCheckInShown(new Date()))

describe('the end of a chapter', () => {
  it('its last part says the chapter is finished', async () => {
    await finish('l2~t', ['l1~d', 'l1~t', 'l2~d'])
    expect(screen.getByRole('heading', { name: 'Chapter finished!' })).toBeInTheDocument()
    expect(screen.getByText('Chương một')).toBeInTheDocument()
  })

  it('the last part of the course says the course is', async () => {
    await finish('l3~t', ['l1~d', 'l1~t', 'l2~d', 'l2~t', 'l3~d'])
    expect(screen.getByRole('heading', { name: 'Course finished!' })).toBeInTheDocument()
    expect(screen.getByText('Khoá HSK 1')).toBeInTheDocument()
  })

  it('not with a lesson of the chapter left', async () => {
    await finish('l2~t', ['l1~d', 'l2~d'])
    expect(screen.getByRole('heading', { name: 'Lesson complete' })).toBeInTheDocument()
  })

  it('a part done again of a finished chapter is only that part', async () => {
    await finish('l2~t', ['l1~d', 'l1~t', 'l2~d', 'l2~t'])
    expect(screen.getByRole('heading', { name: 'Lesson complete' })).toBeInTheDocument()
  })

  it('a failed last part finishes nothing', async () => {
    await finish('l2~t', ['l1~d', 'l1~t', 'l2~d'], 'Sai')
    expect(screen.getByRole('heading', { name: 'Not quite there yet' })).toBeInTheDocument()
  })
})
