import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../app/AppRoutes.tsx'
import { createEmptyProgress, recordAnswer } from '../features/progress/progress.ts'
import { saveProgress } from '../features/progress/storage.ts'
import { DEFAULT_SETTINGS, saveSettings } from '../features/settings/settings.ts'
import { createFakeFetch, jsonResponse } from '../test/fakeFetch.ts'
import { memoryStorage } from '../test/memoryStorage.ts'
import { renderWithProviders } from '../test/renderWithProviders.tsx'

const config = { url: 'https://x.supabase.co', publishableKey: 'k' }
const korean = {
  title: { vi: 'Hàn 1' },
  description: { vi: '' },
  level: 1,
  language: 'ko',
  chapters: [{ id: 'kc', title: { vi: 'C' }, lessons: [{ id: 'k1', title: { vi: 'B' }, words: [], vocab: [{ text: '사과', meaning: { vi: 'quả táo' } }, { text: '배', meaning: { vi: 'quả lê' } }], grammar: [], sentences: [], dialogue: null, questions: [] }] }],
}
const fetchFn = createFakeFetch([
  [/select=content_id,kind/, jsonResponse([{ content_id: 'b', kind: 'course', slug: 'han1', version: 1 }])],
  [/select=content_id,data/, jsonResponse([{ content_id: 'b', data: korean }])],
]).fetch

// Due today: two Chinese words and one Korean word
const now = new Date()
const progress = ['word:你好', 'word:谢谢', 'word:사과'].reduce((p, id) => recordAnswer(p, id as never, false, now), createEmptyProgress())

function open(path: string, studyLanguage: 'zh' | 'ko') {
  const storage = memoryStorage()
  saveSettings({ ...DEFAULT_SETTINGS, studyLanguage }, storage)
  saveProgress(progress, storage)
  renderWithProviders(<AppRoutes />, { path, storage, contentConfig: config, fetchFn })
}

describe('Studying Korean', () => {
  it('counts only Korean words due', async () => {
    open('/study', 'ko')
    expect(await screen.findByText('Words due: 1')).toBeInTheDocument()
  })

  it('counts only Chinese words due while studying Chinese', async () => {
    open('/study', 'zh')
    expect(await screen.findByText('Words due: 2')).toBeInTheDocument()
  })

  it('offers no Chinese-only practice or pages on Study', async () => {
    open('/study', 'ko')
    await screen.findByText('Words due: 1')
    expect(screen.queryByRole('link', { name: /Tones/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Writing/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Readings' })).not.toBeInTheDocument()
  })

  it.each(['/dictionary', '/readings', '/study/hsk', '/study/sets/hsk-1', '/vocabulary/你好', '/settings/tones'])('says %s is only for Chinese instead of leaving', async (path) => {
    open(path, 'ko')
    expect(await screen.findByRole('heading', { level: 1, name: 'This page is only for Chinese' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Keep learning Korean' })).toHaveAttribute('href', '/')
  })

  it('shows no hanzi in the navigation, and no tones in Settings', async () => {
    open('/settings', 'ko')
    expect(await screen.findByRole('link', { name: /Study language.*Korean|Studying.*Korean/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Tones/ })).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/\p{Script=Han}/u)
  })

  it('a flashcard asks only whether the word is known, without pinyin', async () => {
    open('/study/practice?type=flashcard', 'ko')
    fireEvent.click(await screen.findByRole('button', { name: 'Show answer' }))
    expect(screen.getByRole('button', { name: 'Knew it' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: "Didn't know" })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/pinyin/i)
  })

  it('practises Korean words only', async () => {
    open('/study/practice?type=flashcard', 'ko')
    // HanziText puts each character in its own element
    await waitFor(() => expect(document.body.textContent).toContain('사과'), { timeout: 5000 })
    expect(document.body.textContent).not.toContain('你好')
  })

  it('offers the Korean exercise types in Settings, word-picking by its own name', async () => {
    open('/settings/study', 'ko')
    expect(await screen.findByText('Pick the word')).toBeInTheDocument()
    expect(screen.queryByText('Tones')).not.toBeInTheDocument()
    expect(screen.queryByText('Hanzi')).not.toBeInTheDocument()
  })

  it('counts Korean words, not HSK characters, in the statistics', async () => {
    open('/profile/stats', 'ko')
    expect(await screen.findByText('Words')).toBeInTheDocument()
    expect(screen.queryByText('Characters')).not.toBeInTheDocument()
  })
})
