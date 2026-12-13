import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { LessonContent } from '../content/course.ts'
import { emptyReading } from '../content/reading.ts'
import { loadCourseProgress } from '../courses/progress.ts'
import { loadProgress } from '../progress/storage.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { QuizPlayer } from './QuizPlayer.tsx'

/** Only comprehension questions (and the dialogue they are about): no dictionary needed, every question has the right answer "Đúng". */
const lesson = (id: string, n: number): LessonContent => ({
  id,
  title: { vi: id },
  words: [],
  grammar: [],
  sentences: [],
  dialogue: emptyReading(),
  questions: Array.from({ length: n }, () => ({ prompt: { vi: 'Hỏi' }, options: [{ vi: 'Đúng' }, { vi: 'Sai' }], answer: 0 })),
})

/** Answers each question (right or wrong), continues, until `done` is true. */
async function play(user: ReturnType<typeof userEvent.setup>, done: () => boolean, wrongFirst = false) {
  let asked = 0
  while (!done()) {
    const button = await waitFor(() => {
      if (done()) return null
      // Pick, then Check, then Continue
      const check = screen.queryByRole<HTMLButtonElement>('button', { name: 'Check' })
      const b =
        screen.queryByRole('button', { name: 'Continue' }) ??
        (check && !check.disabled ? check : null) ??
        screen.queryByRole('button', { name: asked === 0 && wrongFirst ? 'Sai' : 'Đúng' })
      if (!b) throw new Error('waiting')
      return b
    })
    if (!button) return asked
    if (!['Continue', 'Check'].includes(button.textContent)) asked++
    await user.click(button)
  }
  return asked
}

describe('QuizPlayer', () => {
  it('all right: onDone once, nothing written to SRS or course progress', async () => {
    const storage = memoryStorage()
    const onDone = vi.fn()
    renderWithProviders(<QuizPlayer chunks={[{ lesson: lesson('a', 6), count: 6 }]} onDone={onDone} onExit={() => {}} />, { storage })
    await play(userEvent.setup(), () => onDone.mock.calls.length > 0)
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(onDone).toHaveBeenCalledWith([{ correct: 6, graded: 6 }])
    expect(loadProgress(storage).items).toEqual({})
    expect(loadCourseProgress(storage)).toEqual({})
  })

  it('a wrong answer is not asked again', async () => {
    const onDone = vi.fn()
    renderWithProviders(<QuizPlayer chunks={[{ lesson: lesson('a', 5), count: 5 }]} onDone={onDone} onExit={() => {}} />)
    const asked = await play(userEvent.setup(), () => onDone.mock.calls.length > 0, true)
    expect(asked).toBe(5)
    expect(onDone).toHaveBeenCalledWith([{ correct: 4, graded: 5 }])
  })

  it('stopAfter ends early', async () => {
    const onDone = vi.fn()
    renderWithProviders(
      <QuizPlayer chunks={[{ lesson: lesson('a', 5), count: 5 }, { lesson: lesson('b', 5), count: 5 }]} stopAfter={() => true} onDone={onDone} onExit={() => {}} />,
    )
    await play(userEvent.setup(), () => onDone.mock.calls.length > 0)
    expect(onDone).toHaveBeenCalledWith([{ correct: 5, graded: 5 }])
  })

  it('too few questions: message and Back', async () => {
    const onDone = vi.fn()
    const onExit = vi.fn()
    renderWithProviders(<QuizPlayer chunks={[{ lesson: lesson('x', 1), count: 10 }]} onDone={onDone} onExit={onExit} />)
    expect(screen.getByRole('dialog', { name: 'Test' })).toBeInTheDocument()
    expect(within(await screen.findByRole('dialog')).getByText("This lesson doesn't have enough questions for a test.")).toBeInTheDocument()
    await userEvent.click(within(screen.getByTestId('action-bar')).getByRole('button', { name: 'Back' }))
    expect(onExit).toHaveBeenCalled()
    expect(onDone).not.toHaveBeenCalled()
  })
})

describe('QuizPlayer while waiting for voices', () => {
  it('says it is loading the test, not a lesson', () => {
    vi.stubGlobal('speechSynthesis', { getVoices: () => [], addEventListener() {}, removeEventListener() {}, cancel() {}, speak() {}, resume() {} })
    try {
      renderWithProviders(<QuizPlayer chunks={[{ lesson: lesson('a', 3), count: 3 }]} onDone={() => {}} onExit={() => {}} />)
      expect(screen.getByRole('status')).toHaveTextContent('Loading test…')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('QuizPlayer chunk alignment', () => {
  it('an empty chunk scores {0, 0} at its own index', async () => {
    const onDone = vi.fn()
    renderWithProviders(
      <QuizPlayer chunks={[{ lesson: lesson('a', 3), count: 3 }, { lesson: lesson('e', 0), count: 3 }, { lesson: lesson('b', 3), count: 3 }]} onDone={onDone} onExit={() => {}} />,
    )
    await play(userEvent.setup(), () => onDone.mock.calls.length > 0)
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(onDone).toHaveBeenCalledWith([{ correct: 3, graded: 3 }, { correct: 0, graded: 0 }, { correct: 3, graded: 3 }])
  })

  it('no chunks: shows the too-few screen', () => {
    renderWithProviders(<QuizPlayer chunks={[]} onDone={() => {}} onExit={() => {}} />)
    expect(screen.getByText("This lesson doesn't have enough questions for a test.")).toBeInTheDocument()
  })
})

describe('QuizPlayer too few', () => {
  it('all-empty chunks: too-few screen and onDone not called', async () => {
    const onDone = vi.fn()
    renderWithProviders(<QuizPlayer chunks={[{ lesson: lesson('a', 0), count: 3 }, { lesson: lesson('b', 0), count: 3 }]} onDone={onDone} onExit={() => {}} />)
    expect(await screen.findByText("This lesson doesn't have enough questions for a test.")).toBeInTheDocument()
    expect(onDone).not.toHaveBeenCalled()
  })
})
