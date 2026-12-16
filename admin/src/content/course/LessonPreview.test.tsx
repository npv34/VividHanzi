import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getUiLocale, setUiLocale, type UiLocale } from '../../../../src/i18n/index.ts'
import type { LessonContent } from '../../../../src/features/content/course.ts'
import { DictionaryProvider } from '../../../../src/features/dictionary/DictionaryProvider.tsx'
import { createMemoryCache } from '../../../../src/features/dictionary/runtime/dictionaryCache.ts'
import { RuntimeSourcesProvider } from '../../../../src/features/dictionary/runtime/RuntimeSourcesProvider.tsx'
import { text } from '../../text.ts'
import { LessonPreview } from './LessonPreview.tsx'

const lesson = (words: string[]): LessonContent => ({
  id: 'l1',
  title: { vi: 'Bài' },
  words: words as never,
  grammar: [],
  sentences: [],
  dialogue: null,
  questions: [],
})

const renderPreview = (l: LessonContent) =>
  render(
    <RuntimeSourcesProvider cache={createMemoryCache()}>
      <DictionaryProvider loadChunk={async () => ({ characters: [], words: [] })}>
        <LessonPreview lesson={l} />
      </DictionaryProvider>
    </RuntimeSourcesProvider>,
  )

describe('LessonPreview', () => {
  let locale: UiLocale
  beforeEach(() => {
    locale = getUiLocale()
    setUiLocale('vi')
  })
  afterEach(() => setUiLocale(locale))

  it('shows a hint instead of the button for a lesson without words', () => {
    renderPreview(lesson([]))
    expect(screen.getByText(text.course.previewEmpty)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: text.course.preview })).toBeNull()
  })

  it('plays a lecture-only lesson, half-written blocks included, without the "ask the teacher" button', async () => {
    const user = userEvent.setup()
    renderPreview({
      ...lesson([]),
      lecture: [
        { type: 'say', text: { vi: 'Lời giảng' }, examples: [{ zh: '', pinyin: '' }], repeat: true, strokes: true },
        { type: 'ask', question: { prompt: { vi: 'Thanh mấy?' }, options: [{ vi: 'Thanh 3' }, { vi: 'Thanh 4' }], answer: 0 } },
      ],
    })
    await user.click(screen.getByRole('button', { name: text.course.preview }))
    expect(await screen.findByText('Lời giảng')).toBeInTheDocument()
    expect(screen.queryByText(/[Hh]ỏi giảng viên/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }))
    await user.click(await screen.findByRole('button', { name: /Thanh 3/ }))
    expect(screen.queryByText(/[Hh]ỏi giảng viên/)).not.toBeInTheDocument()
  })

  it('opens the player, closes on exit and never touches localStorage', async () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem')
    const user = userEvent.setup()
    renderPreview(lesson(['char:你']))
    await user.click(screen.getByRole('button', { name: text.course.preview }))
    const exit = await screen.findByRole('button', { name: 'Thoát' })
    await user.click(exit)
    expect(screen.getByRole('button', { name: text.course.preview })).toBeInTheDocument()
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })
})
