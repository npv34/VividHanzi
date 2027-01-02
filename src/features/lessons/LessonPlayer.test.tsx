import { configure, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import type { LessonContent } from '../content/course.ts'
import type { LectureBlock } from '../content/lecture.ts'
import { loadCourseProgress } from '../courses/progress.ts'
import { questionKey } from '../progress/mistakes.ts'
import { createEmptyProgress, recordAnswer } from '../progress/progress.ts'
import { loadProgress, saveProgress } from '../progress/storage.ts'
import { LessonPlayer } from './LessonPlayer.tsx'

const say = (vi: string): LectureBlock => ({ type: 'say', text: { vi }, examples: [] })
const ask = (prompt: string, listen?: string): LectureBlock => ({
  type: 'ask',
  question: { prompt: { vi: prompt }, options: [{ vi: 'Đúng' }, { vi: 'Sai' }], answer: 0 },
  ...(listen && { listen }),
})
const part = (id: string, lecture: LectureBlock[]): LessonContent => ({
  id, title: { vi: 'Bài' }, words: [], grammar: [], sentences: [], dialogue: null, questions: [], lecture,
})

type User = ReturnType<typeof userEvent.setup>
const next = async (user: User) => user.click(await screen.findByRole('button', { name: 'Continue' }))
const answer = async (user: User, option: 'Đúng' | 'Sai') => {
  await user.click(await screen.findByRole('button', { name: option }))
  await user.click(screen.getByRole('button', { name: 'Check' }))
  await next(user)
}
const play = (lesson: LessonContent, storage = memoryStorage(), persist = true, onExit = () => {}) => {
  const view = renderWithProviders(<LessonPlayer lesson={lesson} courseSlug="c" persist={persist} onExit={onExit} />, { storage })
  return { storage, view }
}
const today = (storage: ReturnType<typeof memoryStorage>) => Object.values(loadProgress(storage).activity)
const done = (storage: ReturnType<typeof memoryStorage>, id: string) => loadCourseProgress(storage).c?.lessons[id]

describe('LessonPlayer, a lecture part', () => {
  it('at 50% is done with its score and shows the passed summary; a first answer counts for the day, a retry does not', async () => {
    const user = userEvent.setup()
    const { storage } = play(part('l1~b', [say('Một'), ask('Hỏi 1'), ask('Hỏi 2')]))
    expect((await screen.findAllByText('Lecture · Step 1 of 3')).length).toBeGreaterThan(0)
    // The bar shows only where the learner is
    expect(screen.getByText('1/3')).toBeInTheDocument()
    await next(user)
    await answer(user, 'Sai')
    await answer(user, 'Đúng')
    // Counted apart: the lesson's own total stays 3
    expect(screen.getAllByText('Redoing 1 of 1').length).toBeGreaterThan(0)
    await answer(user, 'Đúng') // the missed one again

    expect(await screen.findByRole('heading', { name: 'Lesson complete' })).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Redo lesson' })).not.toBeInTheDocument()
    expect(done(storage, 'l1~b')?.score).toBe(0.5)
    expect(today(storage)).toEqual([{ answers: 2, correct: 1 }])
    expect(loadProgress(storage).items).toEqual({})
  })

  it('resumed, it does not count the earlier answers again', async () => {
    const user = userEvent.setup()
    const lesson = part('l1~l', [ask('Hỏi 1'), say('Hai')])
    const { storage, view } = play(lesson)
    await answer(user, 'Đúng')
    view.unmount()
    play(lesson, storage)
    expect(await screen.findByText('Hai')).toBeInTheDocument()
    await next(user)
    expect(await screen.findByText('100%')).toBeInTheDocument()
    expect(today(storage)).toEqual([{ answers: 1, correct: 1 }])
  })

  it('without a question it counts once at the end, also under StrictMode, and the check-in sees it', async () => {
    configure({ reactStrictMode: true })
    try {
      const user = userEvent.setup()
      const { storage } = play(part('l1~b', [say('Một')]))
      await screen.findByText('Một')
      expect(today(storage)).toEqual([])
      await next(user)
      await user.click(await screen.findByRole('button', { name: 'Back to course' }))
      expect(screen.getByRole('heading', { name: 'Checked in!' })).toBeInTheDocument()
      expect(today(storage)).toEqual([{ answers: 1, correct: 1 }])
    } finally {
      configure({ reactStrictMode: false })
    }
  })

  it('without a Chinese voice and with only listening questions, plays the talk, is done and counts once', async () => {
    const user = userEvent.setup()
    const { storage } = play(part('l1~b', [say('Một'), ask('Nghe', '马'), say('Hai')]))
    await screen.findByText('Một')
    await next(user)
    await screen.findByText('Hai')
    await next(user)
    expect(await screen.findByRole('heading', { name: 'Lesson complete' })).toBeInTheDocument()
    expect(done(storage, 'l1~b')?.score).toBe(1)
    expect(today(storage)).toEqual([{ answers: 1, correct: 1 }])
  })

  it('with nothing to play on this device, is done but counts nothing, however often it is opened', async () => {
    const lesson = part('l1~b', [ask('Nghe', '马')])
    const { storage, view } = play(lesson)
    expect(await screen.findByRole('heading', { name: 'Lesson complete' })).toBeInTheDocument()
    expect(done(storage, 'l1~b')?.score).toBe(1)
    view.unmount()
    play(lesson, storage)
    await screen.findByRole('heading', { name: 'Lesson complete' })
    expect(today(storage)).toEqual([])
  })

  it('replayed without a question, it counts once per play-through, not on opening', async () => {
    const user = userEvent.setup()
    const lesson = part('l1~b', [say('Một')])
    const { storage, view } = play(lesson)
    await next(user)
    await screen.findByRole('heading', { name: 'Lesson complete' })
    expect(today(storage)).toEqual([{ answers: 1, correct: 1 }])
    view.unmount()
    play(lesson, storage)
    await screen.findByText('Một')
    expect(today(storage)).toEqual([{ answers: 1, correct: 1 }])
    await next(user)
    await screen.findByRole('heading', { name: 'Lesson complete' })
    expect(today(storage)).toEqual([{ answers: 2, correct: 2 }])
  })

  it('a preview counts nothing', async () => {
    const user = userEvent.setup()
    const asked = play(part('l1~b', [ask('Hỏi')]), undefined, false)
    await answer(user, 'Đúng')
    await screen.findByText('100%')
    asked.view.unmount()
    const told = play(part('l1~b', [say('Một')]), undefined, false)
    await next(user)
    await screen.findByText('100%')
    for (const { storage } of [asked, told]) {
      expect(today(storage)).toEqual([])
      expect(loadCourseProgress(storage)).toEqual({})
    }
  })

  it('Continue and leaving stop the Vietnamese voice', async () => {
    const cancel = vi.fn()
    vi.stubGlobal('speechSynthesis', { getVoices: () => [{ lang: 'zh-CN' }, { lang: 'vi-VN' }], addEventListener() {}, removeEventListener() {}, cancel, speak: (u: SpeechSynthesisUtterance) => u.onstart?.({} as SpeechSynthesisEvent), resume() {} })
    vi.stubGlobal('SpeechSynthesisUtterance', class {})
    const { view } = play(part('l1~b', [say('Một'), say('Hai')]))
    await screen.findByText('Một')
    cancel.mockClear()
    await next(userEvent.setup())
    await waitFor(() => expect(cancel).toHaveBeenCalled())
    cancel.mockClear()
    view.unmount()
    expect(cancel).toHaveBeenCalled()
  })
})

describe('LessonPlayer, the book of mistakes', () => {
  const key = questionKey({ kind: 'lecture-ask', text: 'Hỏi 1\n\nĐúng', course: 'c', lesson: 'l1' })

  it('a question answered wrong enters it once; right in the redo part does not count', async () => {
    configure({ reactStrictMode: true })
    try {
      const user = userEvent.setup()
      const { storage } = play(part('l1~b', [ask('Hỏi 1'), ask('Hỏi 2')]))
      await answer(user, 'Sai')
      await answer(user, 'Đúng')
      await answer(user, 'Đúng')
      await screen.findByText('50%')
      const { mistakes } = loadProgress(storage)
      expect(Object.keys(mistakes)).toEqual([key])
      expect(mistakes[key]).toMatchObject({ wrong: 1 })
      expect(mistakes[key]).not.toHaveProperty('rightOn')
    } finally {
      configure({ reactStrictMode: false })
    }
  })

  it('redoing the lesson and being right counts as a right day', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    saveProgress({ ...createEmptyProgress(), mistakes: { [key]: { wrong: 1, wrongAt: '2026-01-01T00:00:00.000Z', changedAt: '2026-01-01T00:00:00.000Z' } } }, storage)
    play(part('l1~b', [ask('Hỏi 1')]), storage)
    await answer(user, 'Đúng')
    expect(loadProgress(storage).mistakes[key]?.rightOn).toBeDefined()
  })

  it('a preview writes nothing in it', async () => {
    const user = userEvent.setup()
    const { storage } = play(part('l1~b', [ask('Hỏi 1')]), undefined, false)
    await answer(user, 'Sai')
    expect(loadProgress(storage).mistakes).toEqual({})
  })
})

describe('a part passes once every missed question is redone right', () => {
  const question = (prompt: string) => ({ prompt: { vi: prompt }, options: [{ vi: 'Đúng' }, { vi: 'Sai' }], answer: 0 })
  const dialogue = { title: { words: [], translation: { vi: '' } }, level: null, tags: [], paragraphs: [], questions: [], vocabulary: [] }
  const { lecture: _, ...base } = part('l1~d', [])
  const text: LessonContent = { ...base, dialogue, questions: [question('Hỏi 1'), question('Hỏi 2')] }

  it('at 50% the first time, redone right: done, with the first score', async () => {
    const user = userEvent.setup()
    const { storage } = play(text)
    await next(user)
    await answer(user, 'Sai')
    await answer(user, 'Đúng')
    await answer(user, 'Đúng')
    expect(await screen.findByRole('heading', { name: 'Lesson complete' })).toBeInTheDocument()
    expect(done(storage, 'l1~d')?.score).toBe(0.5)
  })

  it('never redone right: not done', async () => {
    const user = userEvent.setup()
    const { storage } = play(text)
    await next(user)
    await answer(user, 'Sai')
    await answer(user, 'Đúng')
    await answer(user, 'Sai')
    await answer(user, 'Sai')
    expect(await screen.findByRole('heading', { name: 'Not quite there yet' })).toBeInTheDocument()
    expect(done(storage, 'l1~d')).toBeUndefined()
  })

  it('left before the redo, it asks the missed question again on resuming', async () => {
    const user = userEvent.setup()
    const { storage, view } = play(text)
    await next(user)
    await answer(user, 'Sai')
    await answer(user, 'Đúng')
    expect(loadCourseProgress(storage).c?.current).toMatchObject({ step: 3, wrong: [1] })
    view.unmount()
    play(text, storage)
    expect((await screen.findAllByText('Redoing 1 of 1')).length).toBeGreaterThan(0)
    await answer(user, 'Đúng')
    expect(await screen.findByRole('heading', { name: 'Lesson complete' })).toBeInTheDocument()
  })

  it('the test still needs 80% the first time', async () => {
    const user = userEvent.setup()
    const { storage } = play({ ...text, id: 'l1~t' })
    await answer(user, 'Sai')
    await answer(user, 'Đúng')
    await answer(user, 'Đúng')
    expect(await screen.findByRole('heading', { name: 'Not quite there yet' })).toBeInTheDocument()
    expect(done(storage, 'l1~t')).toBeUndefined()
  })

  it('each question counts for the day once: its first answer, right or wrong', async () => {
    const user = userEvent.setup()
    const { storage } = play(text)
    await next(user)
    await answer(user, 'Sai')
    await answer(user, 'Đúng')
    await answer(user, 'Đúng') // the missed one again
    await screen.findByRole('heading', { name: 'Lesson complete' })
    expect(today(storage)).toEqual([{ answers: 2, correct: 1 }])
  })

  it('resumed, it does not count the earlier questions again', async () => {
    const user = userEvent.setup()
    const { storage, view } = play(text)
    await next(user)
    await answer(user, 'Đúng')
    view.unmount()
    play(text, storage)
    await answer(user, 'Đúng')
    await screen.findByRole('heading', { name: 'Lesson complete' })
    expect(today(storage)).toEqual([{ answers: 2, correct: 2 }])
  })

  it('a preview counts no question, and its summary still shows the goal', async () => {
    const user = userEvent.setup()
    const { storage } = play(text, undefined, false)
    await next(user)
    await answer(user, 'Đúng')
    await answer(user, 'Đúng')
    expect(await screen.findByRole('progressbar', { name: 'Daily goal: 0 of 20 answers' })).toBeInTheDocument()
    expect(today(storage)).toEqual([])
  })
})

describe('words learned before, due for review', () => {
  const words: LessonContent['words'] = ['word:你好', 'word:苹果', 'word:学生', 'word:老师', 'word:水', 'word:茶']
  const { lecture: _, ...base } = part('l1~v', [])
  const vocab: LessonContent = { ...base, words }
  const withDue = (id: string, day = '2026-01-01') => {
    const storage = memoryStorage()
    saveProgress(recordAnswer(createEmptyProgress(), id as 'word:x', true, new Date(day)), storage)
    return storage
  }
  const total = async () => Number(/^1\/(\d+)$/.exec((await screen.findByText(/^1\/\d+$/)).textContent)![1])

  it('add a question to a vocabulary part, the same one when the lesson is resumed', async () => {
    const user = userEvent.setup()
    const plain = play(vocab)
    const own = await total()
    plain.view.unmount()

    const { storage, view } = play(vocab, withDue('word:再见'))
    expect(await total()).toBe(own + 1)
    await next(user)
    expect(loadCourseProgress(storage).c?.current?.oldWords).toEqual(['word:再见'])
    view.unmount()
    play(vocab, storage)
    expect(await screen.findByText(`2/${own + 1}`)).toBeInTheDocument()
  })

  it('are left out of a preview', async () => {
    const plain = play(vocab)
    const own = await total()
    plain.view.unmount()
    play(vocab, withDue('word:再见'), false)
    expect(await total()).toBe(own)
  })
})

describe("a learner who can't listen now", () => {
  it('passes over every question to hear, which then counts neither way', async () => {
    const speech = vi.spyOn(await import('../speech/speech.ts'), 'canSpeak').mockReturnValue(true)
    try {
      const user = userEvent.setup()
      const { storage } = play(part('l1~l', [ask('Hỏi 1'), ask('Nghe 1', '马'), say('Hai'), ask('Nghe 2', '好'), ask('Hỏi 2')]))
      await screen.findByText('Hỏi 1')
      expect(screen.queryByRole('button', { name: "I can't listen now" })).not.toBeInTheDocument()
      await answer(user, 'Sai')
      await user.click(await screen.findByRole('button', { name: "I can't listen now" }))
      await screen.findByText('Hai')
      await next(user)
      expect(await screen.findByText('Hỏi 2')).toBeInTheDocument()
      await answer(user, 'Đúng')
      expect(screen.getByText('Missed earlier')).toBeInTheDocument()
      await answer(user, 'Đúng')
      expect(await screen.findByText('50%')).toBeInTheDocument()
      expect(done(storage, 'l1~l')?.score).toBe(0.5)
    } finally {
      speech.mockRestore()
    }
  })
})
