import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDictionary } from '../../dictionary/dictionary.ts'
import { testCharacters, testWords } from '../../dictionary/testData.ts'
import { createFakeFetch, jsonResponse } from '../../../test/fakeFetch.ts'
import { memoryStorage } from '../../../test/memoryStorage.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { createEmptyProgress, markCharactersTaught } from '../../progress/progress.ts'
import { loadProgress, saveProgress } from '../../progress/storage.ts'
import type { WritingExercise as WritingExerciseType } from '../types.ts'
import { loadSettings } from '../../settings/settings.ts'
import { inSessionFrame } from '../../../test/inSessionFrame.tsx'
import { WritingExercise } from './WritingExercise.tsx'

/*
 * jsdom can't draw, so Hanzi Writer is replaced with a fake that records
 * what the exercise asks of it. The tests call the quiz callbacks as if the
 * user had drawn the strokes.
 */
type QuizOptions = {
  leniency: number
  showHintAfterMisses: number
  onMistake: (stroke: { mistakesOnStroke: number; isBackwards?: boolean }) => void
  onCorrectStroke: (stroke: { strokeNum: number }) => void
  onComplete: () => void
}
type FakeWriter = {
  hanzi: string
  options: { showOutline: boolean }
  quizOptions?: QuizOptions
  highlightStroke: ReturnType<typeof vi.fn>
  showOutline: ReturnType<typeof vi.fn>
  animateCharacter: ReturnType<typeof vi.fn>
  updateColor: ReturnType<typeof vi.fn>
}
const writers = vi.hoisted(() => [] as FakeWriter[])

vi.mock('hanzi-writer', () => ({
  default: {
    create: (_target: HTMLElement, hanzi: string, options: { showOutline: boolean }) => {
      const writer: FakeWriter & Record<string, unknown> = {
        hanzi,
        options,
        quiz: (options: QuizOptions) => {
          writer.quizOptions = options
          return Promise.resolve()
        },
        cancelQuiz: () => {},
        updateColor: vi.fn(),
        highlightStroke: vi.fn(),
        showOutline: vi.fn(() => Promise.resolve()),
        hideOutline: vi.fn(() => Promise.resolve()),
        animateCharacter: vi.fn((options: { onComplete: () => void }) => options.onComplete()),
      }
      writers.push(writer)
      return writer
    },
  },
}))

const dictionary = createDictionary(testCharacters, testWords)
const exercise: WritingExerciseType = { type: 'writing', item: { kind: 'word', entry: testWords[2]! } } // 谢谢
const strokes = { strokes: ['M 0 0 L 1 1'], medians: [[[0, 0], [1, 1]]] }
const online = createFakeFetch([[/hanzi-writer-data/, () => jsonResponse(strokes)]]).fetch

/** Storage where 谢 has already been taught, so 谢谢 is written from memory straight away. */
function taughtStorage() {
  const storage = memoryStorage()
  saveProgress(markCharactersTaught(createEmptyProgress(), ['谢'], new Date()), storage)
  return storage
}

function renderExercise({ fetchFn = online, storage = taughtStorage(), inLesson = false, framed = false } = {}) {
  const onAnswer = vi.fn()
  const onSkip = vi.fn()
  const ui = <WritingExercise exercise={exercise} dictionary={dictionary} onAnswer={onAnswer} onSkip={onSkip} onLookUp={() => {}} inLesson={inLesson} />
  renderWithProviders(framed ? inSessionFrame(ui) : ui, { fetchFn, storage })
  return { onAnswer, onSkip }
}

/** Waits for the pad of the n-th character and returns its writer. */
async function writerFor(index: number) {
  // The next pad comes after a short pause (PAUSE_AFTER_CHARACTER_MS)
  await waitFor(() => expect(writers[index]?.quizOptions).toBeDefined(), { timeout: 3000 })
  return writers[index]!
}

async function write(index: number) {
  const writer = await writerFor(index)
  act(() => writer.quizOptions!.onComplete())
}

beforeEach(() => {
  writers.length = 0
})

describe('WritingExercise', () => {
  it('changes the pen while writing, saves it and keeps the character going', async () => {
    const user = userEvent.setup()
    const storage = taughtStorage()
    renderExercise({ storage })
    const writer = await writerFor(0)
    expect(screen.queryByRole('radio', { name: 'Bold' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Pen' }))
    await user.click(screen.getByRole('radio', { name: 'Bold' }))
    await user.click(screen.getByRole('radio', { name: 'Blue' }))

    expect(loadSettings(storage)).toMatchObject({ penSize: 'bold', penColor: 'blue' })
    expect(writer.updateColor).toHaveBeenCalledWith('strokeColor', expect.any(String), { duration: 0 })
    expect(writer.updateColor).toHaveBeenCalledWith('radicalColor', expect.any(String), { duration: 0 })
    expect(writer.updateColor).toHaveBeenCalledWith('drawingColor', expect.any(String), { duration: 0 })
    expect(screen.getByRole('img', { name: 'Writing box: draw the strokes here' })).toHaveStyle({ '--pen-width': '48' })
    expect(writers).toHaveLength(1)
  })

  it('in a session its buttons and its verdict are in the bottom bar, the look-up buttons above', async () => {
    renderExercise({ framed: true, inLesson: true })
    const bar = screen.getByTestId('action-bar')
    expect(within(bar).getByRole('button', { name: /Hint/ })).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: 'Show me' })).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: 'Skip writing' })).toHaveClass('min-h-11')

    await write(0)
    await write(1)

    expect(within(bar).getByText('Correct!')).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: 'Continue' })).toHaveFocus()
    expect(bar).not.toContainElement(screen.getByRole('button', { name: 'Look up 谢谢 in the dictionary' }))
  })

  it('asks with the meaning and pinyin and writes the word one character at a time', async () => {
    const user = userEvent.setup()
    const { onAnswer } = renderExercise()

    expect(screen.getByText('thanks')).toBeInTheDocument()
    expect(screen.getByText('xièxie')).toBeInTheDocument()
    expect(screen.queryByText('谢谢')).not.toBeInTheDocument()

    await write(0)
    expect((await writerFor(1)).hanzi).toBe('谢')
    await write(1)

    expect(screen.getByText('Correct!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('one or two misses on a stroke are fine; three (the automatic hint) count as help', async () => {
    const user = userEvent.setup()
    const { onAnswer } = renderExercise()

    const first = await writerFor(0)
    act(() => first.quizOptions!.onMistake({ mistakesOnStroke: 2 }))
    await write(0)
    const second = await writerFor(1)
    act(() => second.quizOptions!.onMistake({ mistakesOnStroke: 3 }))
    await write(1)

    expect(screen.getByText('Done, with some help')).toBeInTheDocument()
    await user.keyboard('{Enter}')
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('"Hint" (or H) blinks the character, then flashes the next stroke, and counts as help', async () => {
    const user = userEvent.setup()
    const { onAnswer } = renderExercise()
    const writer = await writerFor(0)
    act(() => writer.quizOptions!.onCorrectStroke({ strokeNum: 0 }))

    await user.keyboard('h')
    expect(writer.showOutline).toHaveBeenCalled()
    await waitFor(() => expect(writer.highlightStroke).toHaveBeenCalledWith(1), { timeout: 2000 })

    await write(0)
    await write(1)
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('in a lesson, help still counts as right; only "Show me" counts as a miss', async () => {
    const user = userEvent.setup()
    const { onAnswer } = renderExercise({ inLesson: true })
    const first = await writerFor(0)
    act(() => first.quizOptions!.onMistake({ mistakesOnStroke: 3 }))
    await write(0)
    await write(1)
    expect(screen.getByText('Done, with some help')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('in a lesson, "Show me" counts as a miss', async () => {
    const user = userEvent.setup()
    const { onAnswer } = renderExercise({ inLesson: true })
    await writerFor(0)
    await user.click(screen.getByRole('button', { name: 'Show me' }))
    await write(1)
    // The verdict says what happened; no "Correct answer" line under it
    expect(screen.getByText('Shown for you')).toBeInTheDocument()
    expect(screen.queryByText('Correct answer')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('"Show me" draws the character and counts as a miss', async () => {
    const user = userEvent.setup()
    renderExercise()
    const writer = await writerFor(0)

    await user.click(screen.getByRole('button', { name: 'Show me' }))
    expect(writer.animateCharacter).toHaveBeenCalled()
    await write(1)

    expect(screen.getByText('Shown for you')).toBeInTheDocument()
  })

  it('without stroke data it can be skipped without counting', async () => {
    const user = userEvent.setup()
    // Offline, and the local copy isn't reachable either
    const { onAnswer, onSkip } = renderExercise({ fetchFn: createFakeFetch().fetch })

    await user.click(await screen.findByRole('button', { name: 'Skip this one' }))
    expect(onSkip).toHaveBeenCalledOnce()
    expect(onAnswer).not.toHaveBeenCalled()
  })

  it('in a lesson it can be skipped while writing, without counting', async () => {
    const user = userEvent.setup()
    const { onAnswer, onSkip } = renderExercise({ inLesson: true })
    await writerFor(0)
    expect(screen.queryByRole('button', { name: 'Skip this one' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Skip writing' }))
    expect(onSkip).toHaveBeenCalledOnce()
    expect(onAnswer).not.toHaveBeenCalled()
  })

  it('learning to trace a character can be skipped, without counting', async () => {
    const { onAnswer, onSkip } = renderExercise({ storage: memoryStorage() })
    await writerFor(0)
    await userEvent.click(screen.getByRole('button', { name: 'Skip this one' }))
    expect(onSkip).toHaveBeenCalledOnce()
    expect(onAnswer).not.toHaveBeenCalled()
  })

  it('in a lesson the skip goes away once the word is written', async () => {
    renderExercise({ inLesson: true })
    await write(0)
    await write(1)
    await screen.findByRole('button', { name: 'Continue' })
    expect(screen.queryByRole('button', { name: 'Skip writing' })).not.toBeInTheDocument()
  })

  it('outside a lesson there is no skip while strokes load', async () => {
    renderExercise()
    await writerFor(0)
    expect(screen.queryByRole('button', { name: 'Skip writing' })).not.toBeInTheDocument()
  })

  it('on a phone in portrait it shows one big pad and the word as small boxes', async () => {
    // A 340 px wide pad area, as on a phone
    class FakeResizeObserver {
      onResize: ResizeObserverCallback
      constructor(onResize: ResizeObserverCallback) {
        this.onResize = onResize
      }
      observe() {
        this.onResize([{ contentRect: { width: 340 } } as ResizeObserverEntry], this as unknown as ResizeObserver)
      }
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    try {
      renderExercise()
      const pad = await screen.findByRole('img', { name: 'Writing box: draw the strokes here' })
      expect(pad).toHaveStyle({ width: '340px' })
      const boxes = within(screen.getByRole('list', { name: 'Characters to write' })).getAllByRole('listitem')
      expect(boxes).toHaveLength(2)
      expect(boxes[0]).toHaveAttribute('aria-current', 'step')

      await write(0)
      expect((await writerFor(1)).hanzi).toBe('谢')
      expect(screen.getAllByRole('img', { name: 'Writing box: draw the strokes here' })).toHaveLength(1)
      expect(boxes[0]).toHaveTextContent('谢')
      expect(boxes[1]).toHaveAttribute('aria-current', 'step')

      await write(1)
      expect(screen.getByText('Correct!')).toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('while tracing, the next stroke can be seen again', async () => {
    const user = userEvent.setup()
    renderExercise({ framed: true, storage: memoryStorage() })
    const writer = await writerFor(0)
    act(() => writer.quizOptions!.onCorrectStroke({ strokeNum: 0 }))
    writer.highlightStroke.mockClear()
    await user.click(within(screen.getByTestId('action-bar')).getByRole('button', { name: /Show the stroke again/ }))
    expect(writer.highlightStroke).toHaveBeenCalledExactlyOnceWith(1)
    expect(writer.showOutline).not.toHaveBeenCalled()
  })

  it('says what was wrong with a stroke until a right one', async () => {
    renderExercise()
    const writer = await writerFor(0)
    act(() => writer.quizOptions!.onMistake({ mistakesOnStroke: 1, isBackwards: false }))
    expect(screen.getByRole('status')).toHaveTextContent('Not quite, try this stroke again')
    act(() => writer.quizOptions!.onMistake({ mistakesOnStroke: 2, isBackwards: true }))
    expect(screen.getByRole('status')).toHaveTextContent('Wrong direction: start from the other end')
    act(() => writer.quizOptions!.onCorrectStroke({ strokeNum: 0 }))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('reads the word aloud on demand', async () => {
    const speakNow = vi.fn()
    vi.stubGlobal('speechSynthesis', { getVoices: () => [{ lang: 'zh-CN' }], addEventListener() {}, removeEventListener() {}, resume() {}, cancel() {}, speak: speakNow })
    vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; constructor(text: string) { this.text = text } })
    try {
      renderExercise()
      await userEvent.click(screen.getByRole('button', { name: 'Listen again' }))
      expect(speakNow).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: '谢谢' }))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('teaches a new character first: traced over its outline, then with hints, then from memory', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    const { onAnswer } = renderExercise({ storage })

    // 谢 appears twice in 谢谢 but is taught once
    expect(screen.getByText('New character: trace it')).toBeInTheDocument()
    expect(screen.getByText(/Time 1 of 3/)).toBeInTheDocument()
    const trace = await writerFor(0)
    expect(trace.hanzi).toBe('谢')
    expect(trace.options.showOutline).toBe(true)
    expect(trace.highlightStroke).toHaveBeenCalledWith(0)
    expect(screen.queryByRole('button', { name: /Hint/ })).not.toBeInTheDocument()
    act(() => trace.quizOptions!.onMistake({ mistakesOnStroke: 3 }))
    await write(0)
    // The traced character stays on screen for a moment before the next step
    expect(screen.getByText('New character: trace it')).toBeInTheDocument()
    expect(
      await screen.findByText('On your own: a wrong stroke is shown', {}, { timeout: 3000 }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Time 2 of 3/)).toBeInTheDocument()
    const guided = await writerFor(1)
    expect(guided.options.showOutline).toBe(false)
    expect(guided.quizOptions!.showHintAfterMisses).toBe(1)
    // Lenient enough for a finger on a phone
    expect(guided.quizOptions!.leniency).toBe(1.3)
    // Help while learning doesn't count
    await user.click(screen.getByRole('button', { name: /Hint/ }))
    await write(1)
    expect(loadProgress(storage).writingTaught).toHaveProperty('谢')

    expect(await screen.findByText('Now write it from memory', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByText(/Time 3 of 3/)).toBeInTheDocument()
    expect((await writerFor(2)).quizOptions!.showHintAfterMisses).toBe(3)
    await write(2)
    await write(3)
    expect(screen.getByText('Correct!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(true)
  })
})
