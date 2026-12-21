import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../app/AppRoutes.tsx'
import { emptyReading } from '../../features/content/reading.ts'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../../features/settings/settings.ts'
import { createFakeFetch, jsonResponse } from '../../test/fakeFetch.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'

const config = { url: 'https://x.supabase.co', publishableKey: 'k' }
const questions = Array.from({ length: 6 }, () => ({ prompt: { vi: 'Hỏi' }, options: [{ vi: 'Đúng' }, { vi: 'Sai' }], answer: 0 }))
const chinese = {
  title: { vi: 'Khoá HSK 1' },
  description: { vi: '' },
  level: 1,
  chapters: [{ id: 'c1', title: { vi: 'Chương' }, lessons: [{ id: 'l1', title: { vi: 'Bài l1' }, words: [], grammar: [], sentences: [], dialogue: emptyReading(), questions }] }],
}
const korean: Record<string, unknown> = {
  title: { vi: 'Hàn 1' },
  description: { vi: '' },
  level: 1,
  language: 'ko',
  chapters: [
    {
      id: 'kc1',
      title: { vi: 'Chương' },
      lessons: [{ id: 'k1', title: { vi: 'Chào hỏi' }, words: [], vocab: [{ text: '사과', meaning: { vi: 'quả táo' } }, { text: '배', meaning: { vi: 'quả lê' } }], grammar: [], sentences: [], dialogue: null, questions: [] }],
    },
  ],
}
// han2 needs han1 finished first: locked for a new learner
const lockedKorean = { ...korean, title: { vi: 'Hàn 2' }, requires: 'han1' }
const fetchFn = createFakeFetch([
  [/select=content_id,kind/, jsonResponse([{ content_id: 'a', kind: 'course', slug: 'hsk1', version: 1 }, { content_id: 'b', kind: 'course', slug: 'han1', version: 1 }, { content_id: 'c', kind: 'course', slug: 'han2', version: 1 }])],
  [/select=content_id,data/, jsonResponse([{ content_id: 'a', data: chinese }, { content_id: 'b', data: korean }, { content_id: 'c', data: lockedKorean }])],
]).fetch

function open(path: string, studyLanguage?: 'zh' | 'ko') {
  const storage = memoryStorage()
  if (studyLanguage) saveSettings({ ...DEFAULT_SETTINGS, studyLanguage }, storage)
  renderWithProviders(<AppRoutes />, { path, storage, contentConfig: config, fetchFn })
  return storage
}

describe('Korean courses for learners', () => {
  it('lists only Korean courses while studying Korean, with a TOPIK level', async () => {
    open('/courses', 'ko')
    expect(await screen.findByText('Hàn 1')).toBeInTheDocument()
    expect(screen.getAllByText('TOPIK 1').length).toBeGreaterThan(0)
    expect(screen.queryByText('Khoá HSK 1')).not.toBeInTheDocument()
  })

  it('lists only Chinese courses while studying Chinese', async () => {
    open('/courses', 'zh')
    expect(await screen.findByText('Khoá HSK 1')).toBeInTheDocument()
    expect(screen.getByText('HSK 1')).toBeInTheDocument()
    expect(screen.queryByText('Hàn 1')).not.toBeInTheDocument()
  })

  it('a Korean course opened by link while studying Chinese asks before switching', async () => {
    const storage = open('/courses/han1', 'zh')
    expect(await screen.findByRole('heading', { name: 'This is a Korean course' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Switch to Korean and open the course' }))
    expect(screen.getByRole('button', { name: 'Keep learning Chinese' })).toHaveFocus()
    expect(loadSettings(storage).studyLanguage).toBe('zh')
    await userEvent.click(screen.getByRole('button', { name: 'Switch to Korean' }))
    expect(await screen.findByRole('heading', { name: 'Hàn 1' })).toBeInTheDocument()
    expect(loadSettings(storage).studyLanguage).toBe('ko')
  })

  it('Home invites to start Korean, not Chinese', async () => {
    open('/', 'ko')
    expect(await screen.findByRole('heading', { name: 'Start learning Korean' })).toBeInTheDocument()
  })

  it('teaches the lesson vocabulary with its meaning', async () => {
    open('/courses/han1/lessons/k1~v1', 'ko')
    expect((await screen.findAllByText('사과')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('quả táo').length).toBeGreaterThan(0)
  })

  it('says so for a locked one too', async () => {
    const storage = open('/courses/han2', 'zh')
    expect(await screen.findByRole('heading', { name: 'This is a Korean course' })).toBeInTheDocument()
    expect(loadSettings(storage).studyLanguage).toBe('zh')
  })

  it('sends a Korean word\'s dictionary page back Home', async () => {
    open('/vocabulary/사과', 'ko')
    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument()
  })
})
