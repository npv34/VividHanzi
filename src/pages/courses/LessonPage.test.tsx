import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LessonPlayer } from '../../features/lessons/LessonPlayer.tsx'
import { parseCourseContent } from '../../features/content/course.ts'
import { AppRoutes } from '../../app/AppRoutes.tsx'
import { hskStudyItems } from '../../features/dictionary/hskDictionary.ts'
import { getStudyItemId } from '../../features/dictionary/studyItem.ts'
import { getMeaningLabel } from '../../features/practice/choiceExercises.ts'
import { loadCourseProgress } from '../../features/courses/progress.ts'
import { markCheckInShown } from '../../features/progress/checkIn.ts'
import { introduceItem } from '../../features/progress/progress.ts'
import { loadProgress } from '../../features/progress/storage.ts'
import { createFakeFetch, jsonResponse } from '../../test/fakeFetch.ts'
import { DEFAULT_SETTINGS, saveSettings } from '../../features/settings/settings.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'

vi.mock('../../features/progress/progress.ts', async (importActual) => {
  const actual = await importActual<typeof import('../../features/progress/progress.ts')>()
  return { ...actual, introduceItem: vi.fn(actual.introduceItem) }
})

const config = { url: 'https://x.supabase.co', publishableKey: 'k' }
const MEANINGS: Record<string, string> = { 水: 'nước', 茶: 'trà' }
const course = {
  title: { vi: 'Khoá' },
  description: { vi: '' },
  level: 1,
  chapters: [
    {
      id: 'c1',
      title: { vi: 'Chương' },
      lessons: [
        {
          id: 'l1',
          title: { vi: 'Bài' },
          words: ['word:水', 'word:茶'],
          meanings: { 'word:水': { vi: 'nước' }, 'word:茶': { vi: 'trà' } },
          grammar: [],
          sentences: [],
          dialogue: null,
          questions: [{ prompt: { vi: 'Hỏi' }, options: [{ vi: 'Đúng' }, { vi: 'Sai' }], answer: 0 }],
        },
      ],
    },
  ],
}
const publishedFetch = createFakeFetch([
  [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'hsk1', version: 1 }])],
  [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: course }])],
]).fetch

const open = (storage: ReturnType<typeof memoryStorage>, path = '/courses/hsk1/lessons/l1~v1', fetchFn = publishedFetch) =>
  renderWithProviders(<AppRoutes />, { path, storage, contentConfig: config, fetchFn })

type User = ReturnType<typeof userEvent.setup>

/** Plays the lesson to the summary, answering right (or always wrong). `seen` collects the progress lines. */
async function play(user: User, wrong = false, seen: string[] = []) {
  for (;;) {
    const action = await waitFor(() => {
      if (screen.queryByRole('button', { name: 'Back to course' })) return 'done'
      if (screen.queryByRole('button', { name: 'Skip this one' })) return 'skip'
      if (screen.queryByRole('button', { name: 'Continue' })) return 'continue'
      if (screen.queryByRole('list', { name: 'Options' })) return 'choose'
      throw new Error('waiting')
    })
    if (action === 'done') return
    const line = screen.queryAllByText(/ · Step \d+ of \d+$|^Redoing /)[0]?.textContent
    if (line && seen.at(-1) !== line) seen.push(line)
    if (action === 'skip') await user.click(screen.getByRole('button', { name: 'Skip this one' }))
    else if (action === 'continue') await user.click(screen.getByRole('button', { name: 'Continue' }))
    else if (screen.queryByRole('heading', { name: 'Hỏi' })) {
      await user.click(screen.getByRole('button', { name: wrong ? 'Sai' : 'Đúng' }))
      await user.click(screen.getByRole('button', { name: 'Check' }))
    } else if (screen.queryByRole('heading', { name: 'Which one has this meaning?' })) {
      // Quick check: the meaning is shown, the options are hanzi
      const options = screen.getByRole('list', { name: 'Options' })
      const labelsOf = (h: string) => [MEANINGS[h]!, getMeaningLabel(hskStudyItems.find((i) => getStudyItemId(i) === `word:${h}`)!)]
      const asked = Object.keys(MEANINGS).find((h) => labelsOf(h).some((label) => screen.queryAllByText(label).some((el) => !options.contains(el))))!
      const pick = within(options).getAllByRole('button').find((b) => b.textContent?.includes(asked) !== wrong)
      await user.click(pick!)
      await user.click(screen.getByRole('button', { name: 'Check' }))
    } else {
      const hanzi = Object.keys(MEANINGS).find((h) => screen.queryAllByText(h).length > 0)!
      // With too few words in the lesson the options show dictionary meanings instead of the teacher's
      const labels = [MEANINGS[hanzi]!, getMeaningLabel(hskStudyItems.find((i) => getStudyItemId(i) === `word:${hanzi}`)!)]
      const buttons = within(screen.getByRole('list', { name: 'Options' })).getAllByRole('button')
      const pick = buttons.find((b) => labels.some((label) => b.textContent?.includes(label)) !== wrong)
      await user.click(pick!)
      await user.click(screen.getByRole('button', { name: 'Check' }))
    }
  }
}

// Shown already today, so it stays out of the way; its own tests clear it
beforeEach(() => markCheckInShown(new Date()))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.mocked(introduceItem).mockClear()
})

describe('Lesson page', () => {
  it('names the lesson in the tab title', async () => {
    open(memoryStorage())
    await waitFor(() => expect(document.title).toBe('Bài · Từ vựng 1 · Bút Son'))
  })
  it('plays every step, shows the summary and saves the lesson as done with its words introduced', async () => {
    const storage = memoryStorage()
    open(storage)
    await play(userEvent.setup())

    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: 'Course finished!' })).toBeInTheDocument()
    expect(within(screen.getByTestId('action-bar')).getByRole('button', { name: 'Back to course' })).toBeInTheDocument()
    expect(screen.getByText('100%')).toBeInTheDocument()
    expect(loadCourseProgress(storage).hsk1?.lessons['l1~v1']?.score).toBe(1)
    expect(loadCourseProgress(storage).hsk1?.current).toBeUndefined()
    expect(Object.keys(loadProgress(storage).items)).toEqual(expect.arrayContaining(['word:水', 'word:茶']))
  })

  it('the progress line names the section (no quick check), and the redone questions', async () => {
    const seen: string[] = []
    open(memoryStorage())
    await play(userEvent.setup(), true, seen)

    expect(seen[0]).toMatch(/^Vocabulary · Step 1 of /)
    expect(seen.some((line) => line.startsWith('Quick check · '))).toBe(false)
    expect(seen.at(-1)).toMatch(/^Redoing \d+ of \d+$/)
    // The redone questions don't make the lesson look longer
    expect(new Set(seen.filter((line) => line.includes('Step')).map((line) => line.split(' of ')[1])).size).toBe(1)
  })

  it('below 80% the lesson is not done and can be redone', async () => {
    const storage = memoryStorage()
    open(storage)
    const user = userEvent.setup()
    await play(user, true)

    expect(screen.getByRole('heading', { name: 'Not quite there yet' })).toBeInTheDocument()
    expect(loadCourseProgress(storage).hsk1?.lessons['l1~v1']).toBeUndefined()
    expect(loadCourseProgress(storage).hsk1?.current).toBeUndefined()
    await user.click(screen.getByRole('button', { name: 'Redo lesson' }))
    expect(await screen.findAllByText(/ · Step 1 of \d+$/)).not.toHaveLength(0)
  })

  it('leaving halfway and coming back resumes at the same step', async () => {
    const storage = memoryStorage()
    const first = open(storage)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Continue' }))
    expect(screen.getAllByText(/ · Step 2 of \d+$/)).not.toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Exit' }))
    expect(loadCourseProgress(storage).hsk1?.current?.step).toBe(1)
    first.unmount()

    open(storage)
    expect(await screen.findAllByText(/ · Step 2 of \d+$/)).not.toHaveLength(0)
  })

  it('starts over when the lesson would be built differently (no voice any more)', async () => {
    vi.stubGlobal('speechSynthesis', { getVoices: () => [{ lang: 'zh-CN' }], addEventListener() {}, removeEventListener() {}, cancel() {}, speak() {}, resume() {} })
    vi.stubGlobal('SpeechSynthesisUtterance', class {})
    const storage = memoryStorage()
    const first = open(storage)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Exit' }))
    expect(loadCourseProgress(storage).hsk1?.current?.step).toBe(1)
    first.unmount()
    vi.unstubAllGlobals()

    open(storage)
    expect(await screen.findAllByText(/ · Step 1 of \d+$/)).not.toHaveLength(0)
  })

  it('says why the lesson is silent when the device has no Chinese voice', async () => {
    open(memoryStorage())
    expect(await screen.findByText(/no Chinese voice/)).toBeInTheDocument()
    expect(screen.getByTestId('session-body').firstElementChild).toHaveTextContent(/no Chinese voice/)
    expect(screen.getByText('How to add a Chinese voice')).toBeInTheDocument()
  })

  it('waits for the voices to arrive before building the steps', async () => {
    let voices: { lang: string }[] = []
    const listeners: (() => void)[] = []
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => voices,
      addEventListener: (_: string, fn: () => void) => listeners.push(fn),
      removeEventListener() {},
      cancel() {},
      speak() {},
      resume() {},
    })
    vi.stubGlobal('SpeechSynthesisUtterance', class {})
    open(memoryStorage())
    await waitFor(() => expect(listeners).not.toHaveLength(0))
    expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent('Loading lesson…')
    voices = [{ lang: 'zh-CN' }]
    // The player's own listener may register after the first one seen above: fire until it shows
    await waitFor(() => {
      listeners.forEach((fn) => fn())
      expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
    })
  })

  it('keeps waiting when the first voices to arrive have no Chinese one (phones load them in batches)', async () => {
    let voices: { lang: string }[] = []
    const listeners: (() => void)[] = []
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => voices,
      addEventListener: (_: string, fn: () => void) => listeners.push(fn),
      removeEventListener() {},
      cancel() {},
      speak() {},
      resume() {},
    })
    vi.stubGlobal('SpeechSynthesisUtterance', class {})
    open(memoryStorage())
    await waitFor(() => expect(listeners).not.toHaveLength(0))
    voices = [{ lang: 'en-US' }]
    await act(async () => {
      listeners.forEach((fn) => fn())
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent('Loading lesson…')
    voices = [{ lang: 'en-US' }, { lang: 'zh-CN' }]
    await waitFor(() => {
      listeners.forEach((fn) => fn())
      expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
    })
    expect(screen.queryByText(/no Chinese voice/)).not.toBeInTheDocument()
  })

  it('finds voices that arrive late without any event (iOS Safari)', async () => {
    let voices: { lang: string }[] = []
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => voices,
      addEventListener() {},
      removeEventListener() {},
      cancel() {},
      speak() {},
      resume() {},
    })
    vi.stubGlobal('SpeechSynthesisUtterance', class {})
    setTimeout(() => (voices = [{ lang: 'zh-CN' }]), 1500)
    open(memoryStorage())
    expect(await screen.findByRole('button', { name: 'Continue' }, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.queryByText(/no Chinese voice/)).not.toBeInTheDocument()
  })

  it('an unknown course shows the not found page', async () => {
    open(memoryStorage(), '/courses/nope/lessons/l1~v1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
  })

  it('shows loading while the content is still syncing', () => {
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, studyLanguage: 'zh' }, storage)
    open(storage, '/courses/hsk1/lessons/l1~v1', (() => new Promise(() => {})) as unknown as typeof fetch)
    expect(screen.getByRole('status')).toHaveTextContent('Loading lesson…')
  })

  it('on a first visit waits for the grammar notes, which come after the courses', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const slowRest = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('kind=neq.course')) await gate
      return publishedFetch(input, init)
    }) as typeof fetch
    open(memoryStorage(), '/courses/hsk1/lessons/l1~v1', slowRest)
    expect(await screen.findByRole('dialog', { name: 'Loading lesson…' })).toBeInTheDocument()
    await act(() => new Promise((done) => setTimeout(done, 50)))
    expect(screen.queryByText(/ · Step 1 of /)).not.toBeInTheDocument()
    release()
    expect(await screen.findAllByText(/ · Step 1 of /)).not.toHaveLength(0)
  })

  it('a comprehension question runs through the player', async () => {
    open(memoryStorage())
    await play(userEvent.setup())
    expect(screen.getByText('100%')).toBeInTheDocument()
  })

  it('with persist off nothing is saved, not even SRS', async () => {
    const storage = memoryStorage()
    const lesson = parseCourseContent(course)!.chapters[0]!.lessons[0]!
    const onFinished = vi.fn()
    renderWithProviders(<LessonPlayer lesson={lesson} courseSlug="hsk1" persist={false} onExit={() => {}} onFinished={onFinished} />, { storage })
    await play(userEvent.setup())
    expect(onFinished).toHaveBeenCalledWith(1)
    expect(loadCourseProgress(storage)).toEqual({})
    expect(loadProgress(storage).items).toEqual({})
    expect(loadProgress(storage).writing).toEqual({})
  })

  it('a double tap on Continue counts the answer once', async () => {
    const storage = memoryStorage()
    open(storage)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Continue' })) // intro
    const hanzi = Object.keys(MEANINGS).find((h) => screen.queryAllByText(h).length > 0)!
    const label = getMeaningLabel(hskStudyItems.find((i) => getStudyItemId(i) === `word:${hanzi}`)!)
    const options = within(screen.getByRole('list', { name: 'Options' })).getAllByRole('button')
    await user.click(options.find((b) => b.textContent?.includes(label) || b.textContent?.includes(MEANINGS[hanzi]!))!)
    await user.click(screen.getByRole('button', { name: 'Check' }))
    const next = screen.getByRole('button', { name: 'Continue' })
    act(() => {
      next.click()
      next.click()
    })
    expect(loadProgress(storage).items[`word:${hanzi}`]?.timesSeen).toBe(1)
    expect(loadCourseProgress(storage).hsk1?.current?.step).toBe(2)
  })
  describe('by part type', () => {
    const base = parseCourseContent(course)!.chapters[0]!.lessons[0]!
    const render = (lesson: typeof base, storage = memoryStorage()) => {
      renderWithProviders(<LessonPlayer lesson={lesson} courseSlug="hsk1" persist onExit={() => {}} />, { storage })
      return storage
    }

    const introducedIds = () => vi.mocked(introduceItem).mock.calls.map((call) => call[1])

    it('finishing a vocabulary part introduces its words', async () => {
      render({ ...base, id: 'l1~v1', questions: [] })
      await play(userEvent.setup())
      expect(introducedIds().sort()).toEqual(['word:水', 'word:茶'])
      expect(screen.getByText('New words').parentElement).toHaveTextContent('2')
    })

    it.each(['t', 'd'])('finishing the ~%s part introduces no word', async (suffix) => {
      const dialogue = { title: { words: [], translation: { vi: '' } }, level: null, tags: [], paragraphs: [], questions: [], vocabulary: [] }
      const storage = render({ ...base, id: `l1~${suffix}`, ...(suffix === 'd' ? { dialogue } : {}) })
      await play(userEvent.setup())
      expect(loadCourseProgress(storage).hsk1?.lessons[`l1~${suffix}`]?.score).toBe(1)
      expect(introduceItem).not.toHaveBeenCalled()
      expect(screen.queryByText('New words')).not.toBeInTheDocument()
    })

    it('a required part with no steps is marked done once and offers Next', async () => {
      const onNext = vi.fn()
      const storage = memoryStorage()
      renderWithProviders(<LessonPlayer lesson={{ ...base, id: 'l1~g', questions: [] }} courseSlug="hsk1" persist onExit={() => {}} onNext={onNext} />, { storage })
      await userEvent.setup().click(await screen.findByRole('button', { name: 'Next part' }))
      expect(onNext).toHaveBeenCalled()
      expect(loadCourseProgress(storage).hsk1?.lessons['l1~g']?.score).toBe(1)
    })

    it('a part with no steps says so, leaves by the exit button and is not marked done', async () => {
      const onExit = vi.fn()
      const storage = memoryStorage()
      renderWithProviders(<LessonPlayer lesson={{ ...base, id: 'l1~s' }} courseSlug="hsk1" persist onExit={onExit} />, { storage })
      expect(within(await screen.findByRole('dialog')).getByText('This part has no exercises on this device.')).toBeInTheDocument()
      await userEvent.setup().click(within(screen.getByTestId('action-bar')).getByRole('button', { name: 'Leave lesson' }))
      expect(onExit).toHaveBeenCalled()
      expect(loadCourseProgress(storage)).toEqual({})
    })
  })
})

describe('Lesson navigation', () => {
  it('an old numbered part URL opens the lesson page', async () => {
    open(memoryStorage(), '/courses/hsk1/lessons/l1~2')
    expect(await screen.findByRole('heading', { level: 1, name: 'Lesson 1 · Bài' })).toBeInTheDocument()
  })

  it('Next part goes to the next lesson page, Back to course to this lesson page', async () => {
    const two = { ...course, chapters: [{ ...course.chapters[0]!, lessons: [course.chapters[0]!.lessons[0]!, { ...course.chapters[0]!.lessons[0]!, id: 'l2' }] }] }
    const fetchFn = createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'course', slug: 'hsk1', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: two }])],
    ]).fetch
    const user = userEvent.setup()
    const first = open(memoryStorage(), '/courses/hsk1/lessons/l1~v1', fetchFn)
    await play(user)
    await user.click(screen.getByRole('button', { name: 'Next part' }))
    // the lesson has one part: finishing it opens the next lesson's page
    expect(await screen.findByRole('heading', { level: 1, name: 'Lesson 2 · Bài' })).toBeInTheDocument()
    first.unmount()

    open(memoryStorage(), '/courses/hsk1/lessons/l1~v1', fetchFn)
    await play(user)
    await user.click(screen.getByRole('button', { name: 'Back to course' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Lesson 1 · Bài' })).toBeInTheDocument()
  })

  describe('the last lesson of an intro course', () => {
    const lectureLesson = (id: string) => ({ id, title: { vi: `Giảng ${id}` }, words: [], grammar: [], sentences: [], dialogue: null, questions: [], lecture: [{ type: 'say', text: { vi: 'Một' }, examples: [] }] })
    const courseOf = (slug: string, level: number, lessons: unknown[], intro = false) => ({ title: { vi: slug }, description: { vi: '' }, level, ...(intro && { intro: true }), chapters: [{ id: `c-${slug}`, title: { vi: 'Chương' }, lessons }] })
    const fetchFn = createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'i', kind: 'course', slug: 'intro', version: 1 }, { content_id: 'h', kind: 'course', slug: 'hsk1', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'i', data: courseOf('Nhập môn', 1, [lectureLesson('i1'), lectureLesson('i2')], true) }, { content_id: 'h', data: courseOf('Khoá Một', 1, [{ ...course.chapters[0]!.lessons[0]!, id: 'h1' }]) }])],
    ]).fetch
    const finish = async (user: User) => {
      await user.click(await screen.findByRole('button', { name: 'Continue' }))
      await screen.findByRole('heading', { name: /^(Lesson complete|Course finished!)$/ })
    }

    it('offers the next course, which opens', async () => {
      const storage = memoryStorage()
      const user = userEvent.setup()
      open(storage, '/courses/intro/lessons/i1~b', fetchFn)
      await finish(user)
      await user.click(await screen.findByRole('button', { name: 'Next part' }))
      await user.click(await screen.findByRole('link', { name: /^Start: / }))
      await finish(user)
      await user.click(await screen.findByRole('button', { name: 'Go to Khoá Một' }))
      expect(await screen.findByRole('heading', { level: 1, name: 'Khoá Một' })).toBeInTheDocument()
    })

    it('with an earlier lesson still undone, behaves as for any course', async () => {
      const user = userEvent.setup()
      open(memoryStorage(), '/courses/intro/lessons/i2~b', fetchFn)
      await finish(user)
      expect(screen.queryByRole('button', { name: /^Go to/ })).not.toBeInTheDocument()
    })
  })

  it('the first lesson of the day checks in before going on; redoing it does not', async () => {
    localStorage.clear()
    const user = userEvent.setup()
    open(memoryStorage())
    await play(user, true)
    await user.click(screen.getByRole('button', { name: 'Redo lesson' }))
    expect(screen.queryByRole('heading', { name: 'Checked in!' })).not.toBeInTheDocument()
    await play(user)
    await user.click(screen.getByRole('button', { name: 'Back to course' }))
    expect(screen.getByRole('heading', { name: 'Checked in!' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Lesson 1 · Bài' })).toBeInTheDocument()
  })
})
