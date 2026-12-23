import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../app/AppRoutes.tsx'
import { saveCourseProgress } from '../../features/courses/progress.ts'
import { createEmptyProgress, introduceItem } from '../../features/progress/progress.ts'
import { loadProgress, saveProgress } from '../../features/progress/storage.ts'
import { canSpeak } from '../../features/speech/speech.ts'
import { createFakeFetch, jsonResponse } from '../../test/fakeFetch.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'

vi.mock('../../features/speech/speech.ts', async (original) => ({
  ...(await original<typeof import('../../features/speech/speech.ts')>()),
  canSpeak: vi.fn(() => true),
  speak: vi.fn(),
  speakMixed: vi.fn(),
  stopSpeaking: vi.fn(),
}))
const recorder = vi.hoisted(() => ({ canRecord: vi.fn(() => true) }))
vi.mock('../../features/speech/recorder.ts', async (original) => ({ ...(await original<typeof import('../../features/speech/recorder.ts')>()), ...recorder }))

const line = (translation: string, ...words: [string, string][]) => ({ words: words.map(([text, pinyin]) => ({ text, pinyin })), translation: { vi: translation } })
const lesson = (id: string, sentences: unknown[], lines: unknown[]) => ({
  id, title: { vi: `Bài ${id}` }, words: ['word:学生'], grammar: [], sentences, questions: [],
  dialogue: { title: line('T', ['对话', 'duì huà']), level: null, tags: [], paragraphs: [{ sentences: lines }] },
})
const course = {
  title: { vi: 'Khoá' }, description: { vi: '' }, level: 1,
  chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [
    lesson('l1', [line('Tôi là học sinh', ['我', 'wǒ'], ['是', 'shì'], ['学生', 'xué sheng'])], [line('Chào cô giáo', ['老师', 'lǎo shī'], ['好', 'hǎo'])]),
    lesson('l2', [line('Chưa học tới', ['他', 'tā'], ['很', 'hěn'], ['忙', 'máng'])], []),
  ] }],
}
const { fetch: fetchFn } = createFakeFetch([
  [/select=content_id,kind/, jsonResponse([{ content_id: 'a', kind: 'course', slug: 'k1', version: 1 }])],
  [/select=content_id,data/, jsonResponse([{ content_id: 'a', data: course }])],
])

function open(path: string, studied = true) {
  const storage = memoryStorage()
  if (studied) {
    saveCourseProgress({ k1: { lessons: { 'l1~v1': { status: 'done', score: 1, at: '2026-12-01T00:00:00.000Z' } } } }, storage)
    saveProgress(introduceItem(createEmptyProgress(), 'word:学生', new Date()), storage)
  }
  renderWithProviders(<AppRoutes />, { path, storage, fetchFn, contentConfig: { url: 'https://x.supabase.co', publishableKey: 'k' } })
  return storage
}

beforeEach(() => {
  // canSpeak says there is a voice; without this the player waits for the list of voices
  vi.mocked(canSpeak).mockReturnValue(true)
  recorder.canRecord.mockReturnValue(true)
})
afterEach(() => vi.unstubAllGlobals())

describe('Study offers', () => {
  it('listening and speaking once there is something to practise', async () => {
    open('/study')
    expect(await screen.findByRole('link', { name: 'Speaking' })).toHaveAttribute('href', '/study/practice?focus=speaking')
    expect(screen.getByRole('link', { name: 'Listening' })).toHaveAttribute('href', '/study/practice?focus=listening')
  })

  it('no speaking without a microphone, no listening without a voice', async () => {
    vi.mocked(canSpeak).mockReturnValue(false)
    recorder.canRecord.mockReturnValue(false)
    open('/study')
    expect(await screen.findByRole('link', { name: 'Mistakes' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Speaking' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Listening' })).not.toBeInTheDocument()
  })
})

describe('Speaking', () => {
  it('goes through the sentences of the lessons studied, model and dialogue, changing no progress', async () => {
    const user = userEvent.setup()
    const storage = open('/study/practice?focus=speaking')
    const before = loadProgress(storage)
    expect(await screen.findByText('Question 1/2')).toBeInTheDocument()
    const seen: string[] = []
    for (let i = 0; i < 2; i++) {
      seen.push(within(screen.getByTestId('session-body')).getByText(/Tôi là học sinh|Chào cô giáo|Chưa học tới/).textContent)
      await user.click(screen.getByRole('button', { name: 'Continue' }))
    }
    expect(seen.toSorted()).toEqual(['Chào cô giáo', 'Tôi là học sinh'])
    expect(screen.getByText('You practised 2 sentences.')).toBeInTheDocument()
    expect(loadProgress(storage)).toEqual(before)
    await user.click(screen.getByRole('button', { name: /again/i }))
    expect(screen.getByText('Question 1/2')).toBeInTheDocument()
  })

  it('says why when there is nothing to say', async () => {
    open('/study/practice?focus=speaking', false)
    expect(await screen.findByText(/No sentences to say yet/)).toBeInTheDocument()
  })
})

describe('Listening', () => {
  it('asks by ear a sentence studied and a word learned, counts for the day and keeps what was missed', async () => {
    const user = userEvent.setup()
    const storage = open('/study/practice?focus=listening')
    expect(await screen.findByText('Card 1 of 2')).toBeInTheDocument()
    const kinds = new Set<string>()
    // Each is answered wrong once, in whichever kind it is asked
    for (let i = 0; i < 2; i++) {
      const body = within(screen.getByTestId('session-body'))
      if (body.queryByRole('textbox')) {
        kinds.add('dictation')
        await user.type(body.getByRole('textbox'), 'wo shi')
      } else if (body.queryByRole('button', { name: '是' })) {
        kinds.add('order')
        for (const text of ['学生', '是', '我']) await user.click(body.getByRole('button', { name: text }))
      } else if (body.queryByText('Which tones does the word you hear have?')) {
        kinds.add('tones')
        await user.click(body.getAllByRole('button').find((b) => /Tone/.test(b.textContent ?? '') && !b.textContent?.includes('Tone 2, then tone neutral'))!)
      } else {
        kinds.add('choice')
        await user.click(within(body.getByRole('list', { name: 'Options' })).getAllByRole('button').find((b) => !b.textContent?.includes('学生'))!)
      }
      await user.click(screen.getByRole('button', { name: 'Check' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
    }
    // A sentence (put in order or typed) and a word (its hanzi or its tones)
    expect(kinds.has('order') !== kinds.has('dictation')).toBe(true)
    expect(kinds.has('choice') !== kinds.has('tones')).toBe(true)
    const missed = await waitFor(() => {
      const found = Object.keys(loadProgress(storage).mistakes).map((key) => JSON.parse(key)[0] as string)
      expect(found).toHaveLength(2)
      return found
    })
    expect(missed.filter((kind) => ['listen-order', 'dictation'].includes(kind))).toHaveLength(1)
    expect(missed.filter((kind) => ['listen-choice', 'listen-tones'].includes(kind))).toHaveLength(1)
    expect(Object.values(loadProgress(storage).activity)[0]?.answers).toBe(2)
  })

  it('says why when there is nothing to hear', async () => {
    open('/study/practice?focus=listening', false)
    expect(await screen.findByText(/Nothing to listen to yet/)).toBeInTheDocument()
  })
})

describe('Today’s session', () => {
  it('opens with what is due, as long as the daily goal allows', async () => {
    open('/study/practice?focus=daily')
    expect(await screen.findByRole('heading', { name: 'Today’s session' })).toBeInTheDocument()
    // One word learned: the review has it, nothing is left to hear about
    expect(await screen.findByText('Card 1 of 1')).toBeInTheDocument()
  })
})
