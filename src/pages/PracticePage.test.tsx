import { act, cleanup, screen, within } from '@testing-library/react'
import { Link, Route, Routes, useNavigationType } from 'react-router'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { topicDefinitions } from '../data/topics.ts'
import { createMemoryCache } from '../features/dictionary/runtime/dictionaryCache.ts'
import { loadMyStudies } from '../features/myStudies/storage.ts'
import { createEmptyProgress, getItemStatus, introduceItem, isDue, isExcluded, recordAnswer } from '../features/progress/progress.ts'
import { questionKey } from '../features/progress/mistakes.ts'
import { loadProgress, saveProgress } from '../features/progress/storage.ts'
import type { ProgressData } from '../features/progress/types.ts'
import { usePublishedContent } from '../features/content/contentContext.ts'
import { hskWordItems } from '../features/dictionary/hskDictionary.ts'
import { getStudyItemId, type StudyItemId } from '../features/dictionary/studyItem.ts'
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '../features/settings/settings.ts'
import { useSettings } from '../features/settings/settingsContext.ts'
import { createFakeFetch, jsonResponse } from '../test/fakeFetch.ts'
import { memoryStorage } from '../test/memoryStorage.ts'
import { renderWithProviders } from '../test/renderWithProviders.tsx'
import { CONTENT_WAIT_MS, PracticePage } from './PracticePage.tsx'
import { answerCurrentExercise, startSession } from '../test/answerExercise.ts'

/** Answers until the session ends: a missed choice question comes back at the end. */
async function finishSession(user: ReturnType<typeof userEvent.setup>) {
  for (let i = 0; i < 50 && !screen.queryByRole('heading', { name: 'Session complete' }); i++) {
    await answerCurrentExercise(user)
  }
}

describe('PracticePage', () => {
  it('uses the session size from the settings', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, sessionSize: 5 }, storage)
    renderWithProviders(<PracticePage />, { storage })
    await startSession(user)

    expect(screen.getByText('Card 1 of 5')).toBeInTheDocument()
  })

  it('saves each answer to progress', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    renderWithProviders(<PracticePage />, { storage })
    await startSession(user)

    await answerCurrentExercise(user)
    await answerCurrentExercise(user)

    expect(screen.getByText(/^Card 3 of \d+$/)).toBeInTheDocument()
    expect(Object.keys(loadProgress(storage).items)).toHaveLength(2)
  })

  it('Undo undoes the last answer and shows that card again, also with Backspace', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    renderWithProviders(<PracticePage />, { storage })
    await startSession(user)
    // Nothing to undo before the first answer
    expect(screen.queryByRole('button', { name: /Undo/ })).not.toBeInTheDocument()

    await answerCurrentExercise(user)
    await answerCurrentExercise(user)
    await user.click(screen.getByRole('button', { name: /Undo/ }))

    expect(screen.getByText(/^Card 2 of \d+$/)).toBeInTheDocument()
    expect(Object.keys(loadProgress(storage).items)).toHaveLength(1)

    await user.keyboard('{Backspace}')
    expect(screen.getByText(/^Card 1 of \d+$/)).toBeInTheDocument()
    expect(loadProgress(storage)).toEqual(createEmptyProgress())
  })
})

describe('PracticePage: choosing exercise types before a session', () => {
  it('asks which exercise types to use, with the saved ones checked, before showing any exercise', () => {
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, exerciseTypes: ['flashcard', 'tone-choice'] }, storage)
    renderWithProviders(<PracticePage />, { storage })

    const choice = screen.getByText('Choose exercise types').closest('details')!
    expect(choice).not.toHaveAttribute('open')
    expect(within(choice).getByRole('group', { name: 'Which exercises do you want?' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /^Flashcards/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /^Meaning/ })).not.toBeChecked()
    expect(screen.queryByText(/^Card 1/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start review' })).toHaveFocus()
  })

  it('the session uses the types picked, and they are saved for next time', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    renderWithProviders(<PracticePage />, { storage })

    await user.click(screen.getByText('Choose exercise types'))
    for (const checkbox of screen.getAllByRole('checkbox')) {
      if (!checkbox.matches(':checked') || within(checkbox.closest('label')!).queryByText('Tones')) continue
      await user.click(checkbox)
    }
    await startSession(user)

    expect(screen.getByRole('heading', { name: 'Which tones are right?' })).toBeInTheDocument()
    expect(loadSettings(storage).exerciseTypes).toEqual(['tone-choice'])
  })

  it('the last type checked cannot be unchecked', () => {
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, exerciseTypes: ['writing'] }, storage)
    renderWithProviders(<PracticePage />, { storage })

    expect(screen.getByRole('checkbox', { name: /^Writing/ })).toBeDisabled()
  })

  it('with writing alone, writes the items that can be written', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, exerciseTypes: ['writing'] }, storage)
    let progress = recordAnswer(createEmptyProgress(), 'word:谢谢', true, new Date())
    progress = recordAnswer(progress, 'word:你好', false, new Date())
    saveProgress(progress, storage)
    renderWithProviders(<PracticePage />, { storage })
    await startSession(user)

    // Only 谢谢 was read right: 你好 can't be written yet
    expect(screen.getByText(/^Card 1 of 1$/)).toBeInTheDocument()
    expect(screen.getByText('New character: trace it')).toBeInTheDocument()
  })

  it('with writing alone and nothing that can be written, says so and lets you pick again', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, exerciseTypes: ['writing'] }, storage)
    renderWithProviders(<PracticePage />, { storage })
    await startSession(user)

    expect(screen.getByText(/^Nothing to write here yet/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Choose other exercises' }))
    expect(screen.getByText('Choose exercise types').closest('details')).toHaveAttribute('open')
    expect(screen.getByRole('button', { name: 'Start review' })).not.toHaveFocus()
    await user.click(screen.getByRole('checkbox', { name: /^Meaning/ }))
    await startSession(user)
    expect(screen.getByRole('heading', { name: 'What does it mean?' })).toBeInTheDocument()
  })

  it('an empty session says so without asking', () => {
    renderWithProviders(<PracticePage />, { path: '/study/practice?focus=difficult' })
    expect(screen.queryByRole('button', { name: 'Start review' })).not.toBeInTheDocument()
  })
})

describe('PracticePage: quick review', () => {
  it('?focus=review only asks about learned words', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, exerciseTypes: ['flashcard'] }, storage)
    saveProgress(introduceItem(createEmptyProgress(), 'word:老师', new Date()), storage)
    renderWithProviders(<PracticePage />, { storage, path: '/study/practice?focus=review' })

    expect(screen.getByRole('heading', { level: 1, name: 'Quick review' })).toBeInTheDocument()
    await startSession(user)
    expect(screen.getByText('老师')).toBeInTheDocument()
  })

  it('?focus=review with nothing learned says so and links to Courses', () => {
    renderWithProviders(<PracticePage />, { path: '/study/practice?focus=review' })

    expect(screen.getByText('Nothing to review yet. Learn a lesson first.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Courses' })).toHaveAttribute('href', '/courses')
    expect(screen.queryByRole('button', { name: 'Start review' })).not.toBeInTheDocument()
  })
})

describe('PracticePage: quick review with the book of mistakes', () => {
  const config = { url: 'https://x.supabase.co', publishableKey: 'k' }
  const question = (prompt: string) => ({ prompt: { vi: prompt }, options: [{ vi: 'Đúng' }, { vi: 'Sai' }], answer: 0 })
  const course = {
    title: { vi: 'K' }, description: { vi: '' }, level: 1,
    chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [{ id: 'l1', title: { vi: 'B' }, words: [], grammar: [], sentences: [], dialogue: null, questions: [], lecture: [{ type: 'ask', question: question('Hỏi 1') }, { type: 'ask', question: question('Hỏi 2') }] }] }],
  }
  const { fetch: fetchFn } = createFakeFetch([
    [/select=content_id,kind/, jsonResponse([{ content_id: 'b', kind: 'course', slug: 'hsk1', version: 1 }])],
    [/select=content_id,data/, jsonResponse([{ content_id: 'b', data: course }])],
  ])
  const key = (prompt: string) => questionKey({ kind: 'lecture-ask', text: `${prompt}\n\nĐúng`, course: 'hsk1', lesson: 'l1' })
  const old = '2026-01-01T00:00:00.000Z'
  const wrong = (n = 1) => ({ wrong: n, wrongAt: old, changedAt: old })
  const open = (progress: ProgressData) => {
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, exerciseTypes: ['flashcard'] }, storage)
    saveProgress(progress, storage)
    renderWithProviders(<PracticePage />, { storage, contentConfig: config, fetchFn, path: '/study/practice?focus=review' })
    return { storage, user: userEvent.setup() }
  }
  const choose = async (user: ReturnType<typeof userEvent.setup>, option: string) => {
    await user.click(screen.getByRole('button', { name: option }))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
  }
  const today = (storage: ReturnType<typeof memoryStorage>) => Object.values(loadProgress(storage).activity)

  it('asks a question again until it is right, counts every answer for the day and no word schedule', async () => {
    const { storage, user } = open({ ...createEmptyProgress(), mistakes: { [key('Hỏi 1')]: wrong(), [key('Đã gỡ')]: wrong(9) } })
    await startSession(user)
    expect(screen.getByText('Card 1 of 1')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Hỏi 1' })).toBeInTheDocument()
    await choose(user, 'Sai')
    expect(screen.getByText('Once more: you missed this one earlier.')).toBeInTheDocument()
    await choose(user, 'Đúng')

    expect(screen.getByRole('heading', { name: 'Session complete' })).toBeInTheDocument()
    expect(screen.getByText('You knew 0 of 1.')).toBeInTheDocument()
    expect(screen.queryByText('You knew all of them. Great job!')).not.toBeInTheDocument()
    expect(today(storage)).toEqual([{ answers: 2, correct: 1 }])
    const progress = loadProgress(storage)
    expect(progress.items).toEqual({})
    expect(progress.mistakes[key('Hỏi 1')]).toMatchObject({ wrong: 2 })
    expect(progress.mistakes[key('Hỏi 1')]).not.toHaveProperty('rightOn')
    expect(progress.mistakes[key('Đã gỡ')]).toEqual(wrong(9))
  })

  it('mixes in learned words, which keep their spaced repetition, and "again" picks a fresh session', async () => {
    const { storage, user } = open({ ...introduceItem(createEmptyProgress(), 'word:老师', new Date()), mistakes: { [key('Hỏi 1')]: wrong() } })
    await startSession(user)
    expect(screen.getByText('Card 1 of 2')).toBeInTheDocument()
    for (let i = 0; i < 2; i++) {
      if (screen.queryByRole('button', { name: 'Show answer' })) await answerCurrentExercise(user)
      else await choose(user, 'Đúng')
    }
    expect(loadProgress(storage).items['word:老师']).toMatchObject({ timesCorrect: 1, masteryLevel: 1 })
    expect(loadProgress(storage).mistakes[key('Hỏi 1')]?.rightOn).toBeDefined()
    expect(today(storage)).toEqual([{ answers: 2, correct: 2 }])

    // The question was right today: only the word is left
    await user.click(screen.getByRole('button', { name: 'Practice again' }))
    expect(screen.getByText('Card 1 of 1')).toBeInTheDocument()
    expect(screen.getByText('老师')).toBeInTheDocument()
  })

  it('Undo takes back the last answer, of a question or a word', async () => {
    const { storage, user } = open({ ...introduceItem(createEmptyProgress(), 'word:老师', new Date()), mistakes: { [key('Hỏi 1')]: wrong() } })
    const before = loadProgress(storage)
    await startSession(user)
    for (let i = 0; i < 2; i++) {
      if (screen.queryByRole('button', { name: 'Show answer' })) await answerCurrentExercise(user)
      else await choose(user, 'Sai')
    }
    await user.click(screen.getByRole('button', { name: /^Undo/ }))
    await user.click(screen.getByRole('button', { name: /^Undo/ }))
    expect(screen.getByText('Card 1 of 2')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Undo/ })).not.toBeInTheDocument()
    const after = loadProgress(storage)
    expect({ ...after, mistakes: {} }).toEqual({ ...before, mistakes: {} })
    expect(after.mistakes[key('Hỏi 1')]).toMatchObject({ wrong: 1, wrongAt: old })
    // It can be answered again
    if (screen.queryByRole('button', { name: 'Show answer' })) await answerCurrentExercise(user)
    else await choose(user, 'Đúng')
    expect(screen.getByText('Card 2 of 2')).toBeInTheDocument()
  })

  it('starts without a word whose entry is slow to arrive', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const storage = memoryStorage()
      let progress = introduceItem(createEmptyProgress(), 'word:老师', new Date())
      progress = introduceItem(progress, 'word:饕餮', new Date())
      saveProgress(progress, storage)
      const loadChunk = vi.fn(() => new Promise<never>(() => {}))
      renderWithProviders(<PracticePage />, { storage, loadChunk, path: '/study/practice?focus=review' })
      expect(loadChunk).toHaveBeenCalled()
      expect(screen.queryByRole('button', { name: 'Start review' })).not.toBeInTheDocument()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(CONTENT_WAIT_MS)
      })
      await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Start review' }))
      expect(screen.getByText('Card 1 of 1')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('with only questions that were removed, there is nothing to review', async () => {
    open({ ...createEmptyProgress(), mistakes: { [key('Đã gỡ')]: wrong() } })
    expect(await screen.findByText('Nothing to review yet. Learn a lesson first.')).toBeInTheDocument()
  })
})

describe('PracticePage: one exercise type', () => {
  it('?type= only gives exercises of that type, whatever the Settings say', async () => {
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, exerciseTypes: ['flashcard'] }, storage)
    saveProgress(introduceItem(createEmptyProgress(), 'word:老师', new Date()), storage)
    renderWithProviders(<PracticePage />, { storage, path: '/study/practice?type=tone-choice' })

    expect(screen.getByRole('heading', { name: 'Tones practice' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Which tones are right?' })).toBeInTheDocument()
  })

  it('?type= only asks about what the user is studying, never new words', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    let progress = createEmptyProgress()
    for (const itemId of ['word:学生', 'word:谢谢', 'word:老师'] as const) progress = introduceItem(progress, itemId, new Date())
    saveProgress(progress, storage)
    renderWithProviders(<PracticePage />, { storage, path: '/study/practice?type=meaning-choice' })

    expect(await screen.findByText(/^Card 1 of 3$/)).toBeInTheDocument()
    await finishSession(user)
    expect(Object.keys(loadProgress(storage).items).sort()).toEqual(['word:学生', 'word:老师', 'word:谢谢'])
  })

  it('?type= without anything studied says so', async () => {
    renderWithProviders(<PracticePage />, { path: '/study/practice?type=meaning-choice' })
    expect(await screen.findByText(/Nothing to practice yet/)).toBeInTheDocument()
  })

  it('an unknown type is not found', () => {
    renderWithProviders(<PracticePage />, { path: '/study/practice?type=karaoke' })
    expect(screen.queryByText(/^Card 1/)).not.toBeInTheDocument()
  })
})

describe('PracticePage: difficult items', () => {
  it('only asks about the difficult items', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    let progress = createEmptyProgress()
    for (const itemId of ['char:你', 'word:谢谢'] as const) {
      for (let i = 0; i < 3; i++) progress = recordAnswer(progress, itemId, false, new Date())
    }
    progress = recordAnswer(progress, 'word:你好', false, new Date())
    saveProgress(progress, storage)
    renderWithProviders(<PracticePage />, { storage, path: '/study/practice?focus=difficult' })

    expect(screen.getByRole('heading', { name: 'Difficult items' })).toBeInTheDocument()
    await startSession(user)
    expect(screen.getByText(/^Card 1 of 2$/)).toBeInTheDocument()
    await finishSession(user)

    // Only the two difficult items got new answers; 你好 kept its single one
    const saved = loadProgress(storage).items
    expect(saved['word:你好']?.timesSeen).toBe(1)
    expect(saved['char:你']!.timesSeen).toBeGreaterThan(3)
    expect(saved['word:谢谢']!.timesSeen).toBeGreaterThan(3)
  })

  it('with no difficult items says so', () => {
    renderWithProviders(<PracticePage />, { path: '/study/practice?focus=difficult' })
    expect(screen.getByText('You have no difficult items right now.')).toBeInTheDocument()
  })
})

describe('PracticePage: practice writing', () => {
  it('only asks to write items already read right', () => {
    const storage = memoryStorage()
    let progress = recordAnswer(createEmptyProgress(), 'word:谢谢', true, new Date())
    progress = recordAnswer(progress, 'word:你好', false, new Date())
    saveProgress(progress, storage)
    renderWithProviders(<PracticePage />, { storage, path: '/study/practice?focus=writing' })

    expect(screen.getByRole('heading', { name: 'Practice writing' })).toBeInTheDocument()
    expect(screen.getByText(/^Card 1 of 1$/)).toBeInTheDocument()
    // 谢 was never written: it is traced first
    expect(screen.getByText('New character: trace it')).toBeInTheDocument()
  })

  it('with nothing to write says so', () => {
    renderWithProviders(<PracticePage />, { path: '/study/practice?focus=writing' })
    expect(screen.getByText(/^Nothing to write yet/)).toBeInTheDocument()
  })
})

describe('PracticePage: writing a lesson and the words written wrong', () => {
  const config = { url: 'https://x.supabase.co', publishableKey: 'k' }
  const lesson = (id: string, title: string, words: string[]) => ({
    id, title: { vi: title, en: title }, words, grammar: [], sentences: [], questions: [],
    dialogue: { words: [], translation: { vi: '' } },
  })
  const course = {
    title: { vi: 'Khoá 1' },
    description: { vi: 'Mô tả' },
    level: 1,
    chapters: [{ id: 'c', title: { vi: 'Chương' }, lessons: [lesson('l1~v1', 'Chào hỏi', ['word:朋友', 'word:谢谢']), lesson('l1~v2', 'Chào hỏi', ['word:再见', 'word:朋友', 'word:一二三四五'])] }],
  }
  const fetchFn = createFakeFetch([
    [/select=content_id,kind/, jsonResponse([{ content_id: 'b', kind: 'course', slug: 'hsk1', version: 1 }])],
    [/select=content_id,data/, jsonResponse([{ content_id: 'b', data: course }])],
  ]).fetch

  it('writes the lesson words in order, with no mastery needed', async () => {
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, meaningLanguage: 'en' }, storage)
    renderWithProviders(<PracticePage />, { storage, contentConfig: config, fetchFn, path: '/study/practice?focus=writing&course=hsk1&lesson=l1' })

    expect(await screen.findByText('Card 1 of 3')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Writing: Chào hỏi' })).toBeInTheDocument()
    expect(screen.getByText(/friend/i)).toBeInTheDocument()
  })

  it('a missing lesson is not found', async () => {
    renderWithProviders(<PracticePage />, { contentConfig: config, fetchFn, path: '/study/practice?focus=writing&course=hsk1&lesson=nope' })
    expect(await screen.findByRole('heading', { name: /not found/i })).toBeInTheDocument()
  })

  it('starts the words written wrong with the most wrong one', async () => {
    const storage = memoryStorage()
    let progress = createEmptyProgress()
    progress = { ...progress, writing: { 'word:朋友': { ...recordAnswer(createEmptyProgress(), 'word:朋友', false, new Date()).items['word:朋友']!, timesWrong: 1, lastWrong: true }, 'word:谢谢': { ...recordAnswer(createEmptyProgress(), 'word:谢谢', false, new Date()).items['word:谢谢']!, timesWrong: 3, lastWrong: true } } }
    saveProgress(progress, storage)
    saveSettings({ ...DEFAULT_SETTINGS, meaningLanguage: 'en' }, storage)
    renderWithProviders(<PracticePage />, { storage, path: '/study/practice?focus=writing-mistakes' })

    expect(screen.getByRole('heading', { name: 'Words written wrong' })).toBeInTheDocument()
    expect(await screen.findByText('Card 1 of 2')).toBeInTheDocument()
    expect(screen.getByText(/thank/i)).toBeInTheDocument()
  })

  it('with no words written wrong says so and links Home', () => {
    renderWithProviders(<PracticePage />, { path: '/study/practice?focus=writing-mistakes' })
    expect(screen.getByText('No words written wrong left.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
  })
})

describe('PracticePage: Learn and Study of a set', () => {
  const colorIds = topicDefinitions.find((topic) => topic.id === 'colors')!.words.map((word) => `word:${word}` as const)
  const now = new Date()

  beforeEach(() => {
    // Entry pages request strokes and sentences when opened; there is no server here
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function renderSession(query: string, progress: ProgressData = createEmptyProgress()) {
    const storage = memoryStorage()
    saveProgress(progress, storage)
    renderWithProviders(<PracticePage />, { storage, path: `/study/practice?set=topic-colors&${query}` })
    return storage
  }

  /** The large hanzi of the entry Learn introduces. */
  function currentLearnHanzi() {
    return document.querySelector('.text-6xl')?.textContent
  }

  it('Learn introduces only unlearned set items and saves the confirmed ones', async () => {
    const user = userEvent.setup()
    const alreadyLearned = introduceItem(createEmptyProgress(), colorIds[0]!, now)
    const storage = renderSession('mode=learn', alreadyLearned)

    expect(screen.getByText('Learn new vocabulary')).toBeInTheDocument()
    expect(screen.getByText('Item 1 of 6')).toBeInTheDocument()
    const shown: string[] = []
    for (const action of ["I've learned it", "Don't learn", "I've learned it"]) {
      shown.push(currentLearnHanzi()!)
      await user.click(screen.getByRole('button', { name: action }))
    }

    expect(shown).not.toContain(colorIds[0]!.slice('word:'.length))
    const progress = loadProgress(storage)
    expect(Object.keys(progress.items).toSorted()).toEqual(
      [colorIds[0], `word:${shown[0]}`, `word:${shown[2]}`].toSorted(),
    )
    // Learning is not answering: it does not add to activity or the streak
    expect(progress.activity).toEqual({})
    expect(Object.keys(loadMyStudies(storage).lastStudied)).toEqual(['topic-colors'])
  })

  it("Learn's buttons are in the bottom bar and ✕ leaves to Study when there is no page before", async () => {
    const user = userEvent.setup()
    // The tab has history from another site, but this is the app's first entry
    window.history.pushState(null, '', '/elsewhere')
    window.history.replaceState({ idx: 0 }, '')
    renderWithProviders(
      <Routes>
        <Route path="/study/practice" element={<PracticePage />} />
        <Route path="/study" element={<p>Study page</p>} />
      </Routes>,
      { path: '/study/practice?set=topic-colors&mode=learn' },
    )
    expect(within(screen.getByTestId('action-bar')).getByRole('button', { name: "I've learned it" })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Exit' }))
    expect(screen.getByText('Study page')).toBeInTheDocument()
  })

  it('✕ goes back to the page before when the session was opened from inside the app', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <Routes>
        <Route path="/from" element={<Link to="/study/practice?set=topic-colors&mode=learn">Open Learn</Link>} />
        <Route path="/study/practice" element={<PracticePage />} />
        <Route path="/study" element={<p>Study page</p>} />
      </Routes>,
      { path: '/from' },
    )
    await user.click(screen.getByRole('link', { name: 'Open Learn' }))
    // What React Router's browser history records for a second in-app entry
    window.history.replaceState({ idx: 1 }, '')
    await user.click(screen.getByRole('button', { name: 'Exit' }))
    expect(screen.getByRole('link', { name: 'Open Learn' })).toBeInTheDocument()
    window.history.replaceState(null, '')
  })

  it("Learn summary's Review now replaces the entry, so ✕ there does not go back into Learn", async () => {
    const user = userEvent.setup()
    function NavType() {
      return <p data-testid="nav-type">{useNavigationType()}</p>
    }
    renderWithProviders(
      <>
        <NavType />
        <Routes>
          <Route path="/study/practice" element={<PracticePage />} />
        </Routes>
      </>,
      { path: '/study/practice?set=topic-colors&mode=learn' },
    )
    const total = Number(screen.getByText(/^Item 1 of/).textContent!.split(' of ')[1])
    for (let i = 0; i < total; i++) await user.click(screen.getByRole('button', { name: "I've learned it" }))
    await user.click(screen.getByRole('link', { name: 'Review them now' }))
    expect(screen.getByTestId('nav-type')).toHaveTextContent('REPLACE')
  })

  it('Learn lets you mark an item as already mastered: it is not due for review for a long time', async () => {
    const user = userEvent.setup()
    const storage = renderSession('mode=learn')

    const known = currentLearnHanzi()!
    await user.click(screen.getByRole('button', { name: 'I already know it' }))

    const item = loadProgress(storage).items[`word:${known}`]
    expect(getItemStatus(item)).toBe('mastered')
    expect(isDue(item, new Date())).toBe(false)
  })

  it("Learn's \"Don't learn\" leaves the item out of later Learn sessions, without learning it", async () => {
    const user = userEvent.setup()
    const storage = renderSession('mode=learn')

    const total = Number(screen.getByText(/^Item 1 of/).textContent!.split(' of ')[1])
    const excluded = currentLearnHanzi()!
    await user.click(screen.getByRole('button', { name: "Don't learn" }))

    const progress = loadProgress(storage)
    expect(progress.items[`word:${excluded}`]).toBeUndefined()
    expect(isExcluded(progress, `word:${excluded}`)).toBe(true)

    // A new Learn session has one item less
    cleanup()
    renderSession('mode=learn', progress)
    expect(screen.getByText(`Item 1 of ${total - 1}`)).toBeInTheDocument()
  })

  it("Learn also works with the keys 1 (don't learn), 2 (already know it) and 3 (learned)", async () => {
    const user = userEvent.setup()
    const storage = renderSession('mode=learn')

    const skipped = currentLearnHanzi()!
    await user.keyboard('1')
    const known = currentLearnHanzi()!
    await user.keyboard('2')
    const learned = currentLearnHanzi()!
    await user.keyboard('3')

    const { items, excluded } = loadProgress(storage)
    expect(items[`word:${skipped}`]).toBeUndefined()
    expect(excluded[`word:${skipped}`]?.excluded).toBe(true)
    expect(getItemStatus(items[`word:${known}`])).toBe('mastered')
    expect(getItemStatus(items[`word:${learned}`])).toBe('learning')
  })

  it('Learn\'s Back undoes the last choice and shows that item again, also from the summary', async () => {
    const user = userEvent.setup()
    const storage = renderSession('mode=learn')

    const total = Number(screen.getByText(/^Item 1 of/).textContent!.split(' of ')[1])
    const first = currentLearnHanzi()!
    await user.click(screen.getByRole('button', { name: "Don't learn" }))
    await user.click(screen.getByRole('button', { name: /Undo/ }))

    expect(screen.getByText(`Item 1 of ${total}`)).toBeInTheDocument()
    expect(currentLearnHanzi()).toBe(first)
    expect(isExcluded(loadProgress(storage), `word:${first}`)).toBe(false)

    for (let i = 0; i < total; i++) await user.click(screen.getByRole('button', { name: "I've learned it" }))
    expect(screen.getByText('Learning session complete')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Undo/ }))
    expect(screen.queryByText('Learning session complete')).toBeNull()
    expect(screen.getByText(`Item ${total} of ${total}`)).toBeInTheDocument()
    expect(Object.keys(loadProgress(storage).items)).toHaveLength(total - 1)
  })

  it('Learn with nothing new says so and does not switch to Study on its own', () => {
    renderSession('mode=learn', colorIds.reduce((result, itemId) => introduceItem(result, itemId, now), createEmptyProgress()))

    expect(screen.getByText("You're caught up. There are no new words to learn in this set.")).toBeInTheDocument()
    expect(screen.queryByText(/^Item 1/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Study' })).toHaveAttribute('href', '/study/practice?set=topic-colors&mode=study')
  })

  it('Study only asks about learned items, never a new one', async () => {
    const user = userEvent.setup()
    const learned = colorIds.slice(0, 3)
    const storage = renderSession('mode=study', learned.reduce((result, itemId) => introduceItem(result, itemId, now), createEmptyProgress()))

    expect(screen.getByText("Review vocabulary you've already learned")).toBeInTheDocument()
    await startSession(user)
    expect(screen.getByText('Card 1 of 3')).toBeInTheDocument()
    await finishSession(user)

    expect(screen.getByRole('heading', { name: 'Session complete' })).toBeInTheDocument()
    expect(Object.keys(loadProgress(storage).items).toSorted()).toEqual(learned.toSorted())
  })

  it('Study with nothing learned says so and offers to start learning', () => {
    renderSession('mode=study')

    expect(screen.getByText("You haven't learned any words from this set yet.")).toBeInTheDocument()
    expect(screen.queryByText(/^Card 1/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start learning' })).toHaveAttribute(
      'href',
      '/study/practice?set=topic-colors&mode=learn',
    )
  })

  it('Study with everything up to date offers to review anyway, and that review only uses learned items', () => {
    const upToDate = recordAnswer(createEmptyProgress(), colorIds[0]!, true, now) // due tomorrow
    renderSession('mode=study', upToDate)

    expect(screen.getByText('All learned items are currently up to date.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Review learned vocabulary anyway' })).toHaveAttribute(
      'href',
      '/study/practice?set=topic-colors&mode=study&scope=all',
    )
  })

  it('"Review anyway" reviews learned items even if not due', async () => {
    const user = userEvent.setup()
    renderSession('mode=study&scope=all', recordAnswer(createEmptyProgress(), colorIds[0]!, true, now))
    await startSession(user)

    expect(screen.getByText('Card 1 of 1')).toBeInTheDocument()
  })
})

describe('PracticePage: meaning language', () => {
  const config = { url: 'https://x.supabase.co', publishableKey: 'k' }
  const FOOD: StudyItemId[] = ['word:苹果', 'word:米饭', 'word:水', 'word:茶']
  const foodContent = (meanings: Record<string, { vi: string }>) =>
    createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'topic_set', slug: 'food', version: 1 }])],
      [
        /select=content_id,data/,
        jsonResponse([
          {
            content_id: 'c1',
            data: {
              name: { vi: 'Đồ ăn' },
              description: { vi: 'Mô tả' },
              icon: '食',
              itemIds: FOOD,
              meanings,
            },
          },
        ]),
      ],
    ]).fetch
  const allVi = {
    'word:苹果': { vi: 'táo tây' },
    'word:米饭': { vi: 'cơm trắng' },
    'word:水': { vi: 'nước lọc' },
    'word:茶': { vi: 'trà nóng' },
  }
  const VI_TEXT = /^(táo tây|cơm trắng|nước lọc|trà nóng)$/
  const VI_ANY = /táo tây|cơm trắng|nước lọc|trà nóng/

  function seededStorage(language: 'vi' | 'en', exerciseTypes: Settings['exerciseTypes'], ids: readonly StudyItemId[] = FOOD) {
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, meaningLanguage: language, exerciseTypes }, storage)
    let progress = createEmptyProgress()
    for (const id of ids) progress = introduceItem(progress, id, new Date())
    saveProgress(progress, storage)
    return storage
  }

  it('a flashcard shows the set meaning, then the dictionary under a label', async () => {
    const user = userEvent.setup()
    renderWithProviders(<PracticePage />, {
      path: '/practice?set=topic-food',
      storage: seededStorage('vi', ['flashcard']),
      contentConfig: config,
      fetchFn: foodContent(allVi),
    })
    await startSession(user)
    await user.click(await screen.findByRole('button', { name: 'Show answer' }))

    expect(screen.getByText(VI_TEXT)).toBeInTheDocument()
    expect(screen.getByText('Dictionary', { selector: 'p' })).toBeInTheDocument()
  })

  it('a language the set lacks falls back to the other meaning, with the dictionary below', async () => {
    const user = userEvent.setup()
    renderWithProviders(<PracticePage />, {
      path: '/practice?set=topic-food',
      storage: seededStorage('en', ['flashcard']),
      contentConfig: config,
      fetchFn: foodContent(allVi),
    })
    await startSession(user)
    await user.click(await screen.findByRole('button', { name: 'Show answer' }))

    expect(screen.getByText(VI_TEXT)).toBeInTheDocument()
    expect(screen.getByText('Dictionary', { selector: 'p' })).toBeInTheDocument()
  })

  it('without set meanings a flashcard looks as before', async () => {
    const user = userEvent.setup()
    renderWithProviders(<PracticePage />, {
      path: '/practice?set=topic-food',
      storage: seededStorage('vi', ['flashcard']),
      contentConfig: config,
      fetchFn: foodContent({}),
    })
    await startSession(user)
    await user.click(await screen.findByRole('button', { name: 'Show answer' }))

    expect(screen.queryByText('Dictionary', { selector: 'p' })).not.toBeInTheDocument()
  })

  it('a meaning question never mixes sources: one set meaning among four items gives dictionary options', async () => {
    const user = userEvent.setup()
    renderWithProviders(<PracticePage />, {
      path: '/practice?set=topic-food',
      storage: seededStorage('vi', ['meaning-choice']),
      contentConfig: config,
      fetchFn: foodContent({ 'word:苹果': { vi: 'táo tây' } }),
    })
    await startSession(user)

    for (let i = 0; i < FOOD.length; i++) {
      const options = within(await screen.findByRole('list', { name: 'Options' })).getAllByRole('button')
      for (const option of options) expect(option).not.toHaveTextContent('táo tây')
      await answerCurrentExercise(user)
    }
  })

  it('the mixed session shows the set meaning of a word', async () => {
    const user = userEvent.setup()
    function ContentStatus() {
      return usePublishedContent().status === 'ready' ? <p>content ready</p> : null
    }
    renderWithProviders(
      <>
        <PracticePage />
        <ContentStatus />
      </>,
      {
        path: '/practice',
        storage: seededStorage('vi', ['flashcard'], ['word:苹果']),
        contentConfig: config,
        // Whatever words the session picks, the set has a meaning for them
        fetchFn: foodContent(Object.fromEntries(hskWordItems.map((item) => [getStudyItemId(item), { vi: `nghĩa ${item.entry.hanzi}` }]))),
      },
    )
    await screen.findByText('content ready')
    await startSession(user)
    await user.click(await screen.findByRole('button', { name: 'Show answer' }))

    expect(await screen.findByText(/^nghĩa /)).toBeInTheDocument()
  })

  it('changing the language mid-session keeps the current session; a new session uses it', async () => {
    const user = userEvent.setup()
    function Switch() {
      const { updateSettings } = useSettings()
      return <button onClick={() => updateSettings({ meaningLanguage: 'en' })}>switch to en</button>
    }
    const bothLanguages = Object.fromEntries(
      Object.entries(allVi).map(([id, text]) => [id, { vi: text.vi, en: `teacher ${text.vi}` }]),
    )
    renderWithProviders(
      <>
        <PracticePage />
        <Switch />
      </>,
      {
        path: '/practice?set=topic-food&scope=all',
        storage: seededStorage('vi', ['flashcard']),
        contentConfig: config,
        fetchFn: foodContent(bothLanguages),
      },
    )
    await startSession(user)
    await user.click(await screen.findByRole('button', { name: 'Show answer' }))
    expect(screen.getByText(VI_TEXT)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'switch to en' }))
    expect(screen.getByText(VI_TEXT)).toBeInTheDocument()
    expect(screen.queryByText(/^teacher /)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Both' }))
    await finishSession(user)
    await user.click(screen.getByRole('button', { name: 'Practice again' }))
    await user.click(await screen.findByRole('button', { name: 'Show answer' }))
    expect(screen.getByText(/^teacher /)).toBeInTheDocument()
  })

  it('a session that builds on mount waits for the published content', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const inner = foodContent(allVi)
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
      await gate
      return inner(input, init)
    }) as typeof fetch
    const storage = seededStorage('vi', ['flashcard'])
    renderWithProviders(<PracticePage />, { path: '/practice?type=meaning-choice', storage, contentConfig: config, fetchFn })

    expect(await screen.findByRole('status')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Options' })).not.toBeInTheDocument()
    release()
    expect(await screen.findByRole('list', { name: 'Options' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Options' })).toHaveTextContent(VI_ANY)
  })

  it('starts from the cached content without waiting for a slow sync', async () => {
    const cache = createMemoryCache()
    await cache.set({
      key: 'content:manifest',
      data: [
        {
          contentId: 'c1',
          kind: 'topic_set',
          slug: 'food',
          version: 1,
          data: { name: { vi: 'Đồ ăn' }, description: { vi: 'Mô tả' }, icon: '食', itemIds: FOOD, meanings: allVi },
          retired: false,
        },
      ],
      fetchedAt: 1,
      source: 'vividhanzi-content-v1',
    })
    // The sync never finishes
    const fetchFn = (() => new Promise<Response>(() => {})) as typeof fetch
    renderWithProviders(<PracticePage />, {
      path: '/practice?type=meaning-choice',
      storage: seededStorage('vi', ['flashcard']),
      contentConfig: config,
      cache,
      fetchFn,
    })

    const options = await screen.findByRole('list', { name: 'Options' })
    expect(options).toHaveTextContent(VI_ANY)
  })

  it('starts after 3 seconds when nothing is cached and the sync is still pending', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const fetchFn = (() => new Promise<Response>(() => {})) as typeof fetch
      renderWithProviders(<PracticePage />, {
        path: '/practice?type=meaning-choice',
        storage: seededStorage('vi', ['flashcard']),
        contentConfig: config,
        fetchFn,
      })
      expect(await screen.findByRole('status')).toBeInTheDocument()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2900)
      })
      expect(screen.queryByRole('list', { name: 'Options' })).not.toBeInTheDocument()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200)
      })
      expect(screen.getByRole('list', { name: 'Options' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('a running session keeps its state when the published content re-syncs', async () => {
    const user = userEvent.setup()
    let hold: Promise<void> | undefined
    let release: () => void = () => {}
    const inner = foodContent(allVi)
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
      await hold
      return inner(input, init)
    }) as typeof fetch
    renderWithProviders(<PracticePage />, {
      path: '/practice?type=meaning-choice',
      storage: seededStorage('vi', ['flashcard']),
      contentConfig: config,
      fetchFn,
    })
    await screen.findByRole('list', { name: 'Options' })
    await answerCurrentExercise(user)
    expect(screen.getByText(/^Card 2 of \d+$/)).toBeInTheDocument()

    hold = new Promise<void>((resolve) => (release = resolve))
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    // Syncing again: the session stays, with the same card
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByText(/^Card 2 of \d+$/)).toBeInTheDocument()
    await act(async () => release())
    expect(screen.getByText(/^Card 2 of \d+$/)).toBeInTheDocument()
  })

  it('the Learn card shows the set meaning, then the dictionary ones', async () => {
    renderWithProviders(<PracticePage />, {
      path: '/practice?set=topic-food&mode=learn',
      storage: (() => {
        const storage = memoryStorage()
        saveSettings({ ...DEFAULT_SETTINGS, meaningLanguage: 'vi' }, storage)
        return storage
      })(),
      contentConfig: config,
      fetchFn: foodContent(allVi),
    })

    expect(await screen.findByText(VI_TEXT)).toBeInTheDocument()
    expect(screen.getByText('Dictionary', { selector: 'p' })).toBeInTheDocument()
  })

  it('a session without Supabase shows the dictionary meaning as before', async () => {
    const user = userEvent.setup()
    renderWithProviders(<PracticePage />, {
      path: '/practice?set=topic-food',
      storage: seededStorage('vi', ['flashcard']),
    })
    await startSession(user)
    await user.click(await screen.findByRole('button', { name: 'Show answer' }))

    expect(screen.queryByText('Dictionary', { selector: 'p' })).not.toBeInTheDocument()
    expect(screen.queryByText(VI_TEXT)).not.toBeInTheDocument()
  })
})
