import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import type { LessonSentence } from '../content/course.ts'
import { loadProgress } from '../progress/storage.ts'
import { playSound } from '../sounds/sounds.ts'
import { RecallSession } from './RecallSession.tsx'

const fake = vi.hoisted(() => ({ score: vi.fn(), load: vi.fn(async () => {}), installed: false, state: { status: 'ready', lang: 'zh' } as { status: string; lang?: string } }))
vi.mock('../speech/recognizer/recognizer.ts', () => ({
  recognizer: { getState: () => fake.state, subscribe: () => () => {}, load: fake.load, score: fake.score },
  recognizerInstalled: () => fake.installed,
}))
const mic = vi.hoisted(() => ({ start: vi.fn() }))
vi.mock('../speech/recorder.ts', () => ({ canRecord: () => true, startRecording: mic.start }))
vi.mock('../sounds/sounds.ts', () => ({ playSound: vi.fn() }))

const tea: LessonSentence = { words: [{ text: '她', pinyin: 'tā' }, { text: '喜欢', pinyin: 'xǐ huan' }, { text: '喝', pinyin: 'hē' }, { text: '茶', pinyin: 'chá' }, { text: '。' }], translation: { vi: 'Cô ấy thích uống trà.', en: 'She likes drinking tea.' } }
const student: LessonSentence = { words: [{ text: '我', pinyin: 'wǒ' }, { text: '是', pinyin: 'shì' }, { text: '学生', pinyin: 'xué sheng' }], translation: { vi: 'Tôi là học sinh.', en: 'I am a student.' } }
type User = ReturnType<typeof userEvent.setup>
const say = async (user: User, button: string, text: string) => {
  fake.score.mockResolvedValueOnce(text)
  await user.click(await screen.findByRole('button', { name: button }))
  await user.click(await screen.findByRole('button', { name: 'Stop' }))
}
const open = (...sentences: LessonSentence[]) => renderWithProviders(<RecallSession sentences={sentences} onRestart={() => {}} onExit={() => {}} />)

beforeEach(() => {
  fake.score.mockReset()
  mic.start.mockReset().mockImplementation(async () => ({ stop: async () => new Blob(['a']), ended: new Promise<Blob>(() => {}) }))
  fake.load.mockClear()
  fake.installed = false
  fake.state = { status: 'ready', lang: 'zh' }
  vi.mocked(playSound).mockClear()
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }))
})

describe('RecallSession', () => {
  it('shows only the meaning, until the same sounds are said', async () => {
    const user = userEvent.setup()
    open(tea)
    expect(screen.getByText('She likes drinking tea.')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '她喜欢喝茶。' })).not.toBeInTheDocument()
    await say(user, 'Tap to speak', '他喜欢喝茶。')
    expect((await screen.findAllByText('You said it!')).length).toBeGreaterThan(0)
    expect(screen.getByRole('group', { name: '她喜欢喝茶。' })).toBeInTheDocument()
    await waitFor(() => expect(playSound).toHaveBeenCalledWith('correct'))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('You said 1 of 1 sentences.')).toBeInTheDocument()
  })

  it('another sentence is set beside it, not called wrong: the learner can say it meant the same', async () => {
    const user = userEvent.setup()
    open(tea)
    await say(user, 'Tap to speak', '她爱喝茶')
    expect(await screen.findByText('We heard: 她爱喝茶')).toBeInTheDocument()
    // What was said is green, the rest plain
    expect(screen.getByText('喝').closest('[class*=border-b-4]')).toHaveClass('text-success')
    expect(screen.getByText('喜').closest('[class*=border-b-4]')).not.toHaveClass('text-danger')
    await user.click(screen.getByRole('button', { name: 'I said it my way' }))
    expect(await screen.findByText('You said 1 of 1 sentences.')).toBeInTheDocument()
  })

  it('hints come word by word', async () => {
    const user = userEvent.setup()
    open(tea)
    await user.click(screen.getByRole('button', { name: 'Hint' }))
    expect(screen.getByText('她 ＿＿ ＿ ＿')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Hint' }))
    expect(screen.getByText('她 喜欢 ＿ ＿')).toBeInTheDocument()
  })

  it('a sentence only looked at is listed at the end; the next one starts from scratch', async () => {
    const user = userEvent.setup()
    open(tea, student)
    await user.click(screen.getByRole('button', { name: 'Hint' }))
    await user.click(screen.getByRole('button', { name: 'Show the sentence' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText('I am a student.')).toBeInTheDocument()
    expect(screen.queryByText(/＿/)).not.toBeInTheDocument()
    await say(user, 'Tap to speak', '我是学生。')
    await screen.findAllByText('You said it!')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('You said 1 of 2 sentences.')).toBeInTheDocument()
    expect(screen.getByText('她喜欢喝茶。')).toBeInTheDocument()
    expect(screen.queryByText('我是学生')).not.toBeInTheDocument()
  })

  it('nothing recognized asks for another try, and keeps the sentence hidden', async () => {
    const user = userEvent.setup()
    open(tea)
    await say(user, 'Tap to speak', '')
    expect(await screen.findByText('That was not clear. Tap to say it again.')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '她喜欢喝茶。' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tap to speak' })).toBeEnabled()
  })

  it('asks before downloading, and the sentence can be looked at without it', async () => {
    const user = userEvent.setup()
    fake.state = { status: 'idle' }
    open(tea)
    expect(screen.getByRole('button', { name: 'Tap to speak' })).toBeDisabled()
    expect(fake.load).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /Download/ }))
    expect(fake.load).toHaveBeenCalledWith('zh')
    await user.click(screen.getByRole('button', { name: 'Show the sentence' }))
    expect(screen.getByRole('group', { name: '她喜欢喝茶。' })).toBeInTheDocument()
  })

  it('once downloaded, is made ready by itself', () => {
    fake.state = { status: 'idle' }
    fake.installed = true
    open(tea)
    expect(fake.load).toHaveBeenCalledWith('zh')
  })

  it('a second try that is silent, or has no microphone, can be tried again or left', async () => {
    const user = userEvent.setup()
    open(tea)
    await say(user, 'Tap to speak', '她爱喝茶')
    await screen.findByText('We heard: 她爱喝茶')
    mic.start.mockRejectedValueOnce(new Error('NotAllowedError'))
    await user.click(screen.getByRole('button', { name: 'Say it again' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tap to speak' })).toBeEnabled()

    await say(user, 'Tap to speak', '她爱喝茶')
    await screen.findByText('We heard: 她爱喝茶')
    mic.start.mockImplementationOnce(async (_: number, onSamples: (samples: Float32Array) => void) => {
      setTimeout(() => onSamples(new Float32Array(16_000 * 7)))
      return { stop: async () => new Blob(['b']), ended: new Promise<Blob>(() => {}) }
    })
    await user.click(screen.getByRole('button', { name: 'Say it again' }))
    expect(await screen.findByText('That was not clear. Tap to say it again.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tap to speak' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Show the sentence' })).toBeInTheDocument()
  })

  it('another language than the one loaded is offered, not downloaded', async () => {
    fake.state = { status: 'ready', lang: 'ko' }
    open(tea)
    expect(screen.getByRole('button', { name: /Download/ })).toBeInTheDocument()
    expect(fake.load).not.toHaveBeenCalled()
  })

  it('says that tones are not checked, and what was heard when it is written otherwise', async () => {
    const user = userEvent.setup()
    open(tea)
    await say(user, 'Tap to speak', '他喜欢喝茶。')
    await screen.findAllByText('You said it!')
    expect(screen.getByText('We heard: 他喜欢喝茶。')).toBeInTheDocument()
    expect(screen.getByText('Tones are not checked here.')).toBeInTheDocument()
  })

  it('the next sentence takes the focus', async () => {
    const user = userEvent.setup()
    open(tea, student)
    await user.click(screen.getByRole('button', { name: 'Show the sentence' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText('I am a student.')).toHaveFocus()
  })

  it('a sentence said counts for the day, right when it is the sentence or meant the same; one only looked at does not', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    renderWithProviders(<RecallSession sentences={[tea, student, tea]} onRestart={() => {}} onExit={() => {}} />, { storage })
    await say(user, 'Tap to speak', '她爱喝茶')
    await user.click(await screen.findByRole('button', { name: 'I said it my way' }))
    await say(user, 'Tap to speak', '你好')
    await screen.findByText('We heard: 你好')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Show the sentence' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(Object.values(loadProgress(storage).activity)).toEqual([{ answers: 2, correct: 1 }])
    expect(await screen.findByRole('progressbar', { name: 'Daily goal: 2 of 20 answers' })).toBeInTheDocument()
  })
})
