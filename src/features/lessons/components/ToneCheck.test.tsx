import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setUiLocale } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import type { ScoreResult, ScorerState } from '../../speech/pronunciation/scorer.ts'
import { ToneCheck } from './ToneCheck.tsx'

const judge = vi.hoisted(() => ({ spy: vi.fn(), throwNext: false }))
vi.mock('../../speech/pronunciation/judge.ts', async (original) => {
  const real = await original<typeof import('../../speech/pronunciation/judge.ts')>()
  return { ...real, judgeTones: (...args: Parameters<typeof real.judgeTones>) => (judge.spy(), judge.throwNext && ((judge.throwNext = false), (() => { throw new Error('x') })()), real.judgeTones(...args)) }
})

const fake = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  return {
    state: { status: 'idle' } as ScorerState,
    listeners,
    load: vi.fn(async () => {}),
    score: vi.fn(),
    installed: false,
  }
})
vi.mock('../../speech/pronunciation/scorer.ts', () => ({
  scorer: {
    getState: () => fake.state,
    subscribe: (l: () => void) => (fake.listeners.add(l), () => fake.listeners.delete(l)),
    load: fake.load,
    score: fake.score,
  },
  wasInstalled: () => fake.installed,
}))
const speech = vi.hoisted(() => ({ speak: vi.fn() }))
vi.mock('../../speech/speech.ts', () => speech)

const setState = (s: ScorerState) =>
  act(() => {
    fake.state = s
    fake.listeners.forEach((l) => l())
  })

const sentence: LessonSentence = {
  words: [{ text: '我', pinyin: 'wǒ' }, { text: '四', pinyin: 'sì' }, { text: '。' }],
  translation: { vi: '', en: '' },
}
const syl = (text: string, e: number, h: number, p: number) => ({ text, tone_expected: e, tone_heard: h, tone_prob: p })
const scored = (si: ScoreResult['words'][0]['syllables'][0]): ScoreResult => ({
  prob: 0.9,
  words: [
    { text: '我', omitted: false, syllables: [syl('我', 3, 3, 0.9)] },
    { text: '四', omitted: false, syllables: [si] },
  ],
})
const wrongSi = scored(syl('四', 4, 1, 0.02))
const blob = () => new Blob(['a'])

beforeEach(() => {
  fake.state = { status: 'idle' }
  fake.installed = false
  fake.load.mockClear()
  fake.score.mockReset()
  setUiLocale('vi')
})
afterEach(() => setUiLocale('en'))

describe('ToneCheck', () => {
  it('renders nothing for an erhua sentence', () => {
    const erhua: LessonSentence = { words: [{ text: '花儿', pinyin: 'huā r' }], translation: { vi: '', en: '' } }
    const { container } = render(<ToneCheck sentence={erhua} recording={undefined} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('idle shows the offer and Download calls load()', async () => {
    render(<ToneCheck sentence={sentence} recording={undefined} />)
    expect(screen.getByText(/76 MB/)).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tải bộ chấm' }))
    expect(fake.load).toHaveBeenCalledOnce()
  })

  it('auto-loads when installed', () => {
    fake.installed = true
    render(<ToneCheck sentence={sentence} recording={undefined} />)
    expect(fake.load).toHaveBeenCalledOnce()
  })

  it('downloading shows the percent, and no NaN on a cache hit', () => {
    fake.state = { status: 'downloading', loaded: 38, total: 76 }
    const view = render(<ToneCheck sentence={sentence} recording={undefined} />)
    expect(screen.getByText('Đang tải bộ chấm… 50%')).toBeInTheDocument()
    fake.state = { status: 'downloading', loaded: 0, total: 0 }
    view.rerender(<ToneCheck sentence={sentence} recording={undefined} />)
    expect(screen.getByText('Đang nạp bộ chấm…')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('the download progress is outside the live region; result messages are inside', async () => {
    fake.state = { status: 'downloading', loaded: 38, total: 76 }
    const view = render(<ToneCheck sentence={sentence} recording={undefined} />)
    expect(screen.getByText('Đang tải bộ chấm… 50%').closest('[aria-live]')).toBeNull()
    fake.state = { status: 'ready' }
    fake.score.mockResolvedValue(scored(syl('四', 4, 4, 0.9)))
    view.rerender(<ToneCheck sentence={sentence} recording={blob()} />)
    expect((await screen.findByText('Thanh điệu tốt!')).closest('[aria-live]')).not.toBeNull()
  })

  it('a sandhi tone is marked: 你 written 3, needed 2', async () => {
    fake.state = { status: 'ready' }
    const ni: LessonSentence = { words: [{ text: '你', pinyin: 'nǐ' }], translation: { vi: '', en: '' } }
    fake.score.mockResolvedValue({ prob: 0.9, words: [{ text: '你', omitted: false, syllables: [syl('你', 2, 3, 0.02)] }] })
    render(<ToneCheck sentence={ni} recording={blob()} />)
    expect(await screen.findByText('你 nǐ: bạn đọc thành thanh 3, cần thanh 2 (biến điệu)')).toBeInTheDocument()
  })

  it('judgeTones throwing shows the scoring-error line', async () => {
    fake.state = { status: 'ready' }
    judge.throwNext = true
    fake.score.mockResolvedValue(wrongSi)
    render(<ToneCheck sentence={sentence} recording={blob()} />)
    expect(await screen.findByText('Lần này chưa chấm được, thử ghi lại.')).toBeInTheDocument()
  })

  it('ready + recording shows Checking… then the cells and the wrong-tone line', async () => {
    fake.state = { status: 'ready' }
    let finish: (r: ScoreResult) => void = () => {}
    fake.score.mockReturnValue(new Promise((r) => (finish = r)))
    render(<ToneCheck sentence={sentence} recording={blob()} />)
    expect(screen.getByText('Đang chấm…')).toBeInTheDocument()
    await act(async () => finish(wrongSi))
    expect(screen.getByLabelText('我 đúng')).toHaveTextContent('✓')
    expect(screen.getByLabelText('四 sai thanh')).toHaveTextContent('✗')
    expect(screen.getByText('四 sì: bạn đọc thành thanh 1, cần thanh 4')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Nghe 四' }))
    expect(speech.speak).toHaveBeenCalledWith('四')
  })

  it('neutral tone shows thanh nhẹ', async () => {
    fake.state = { status: 'ready' }
    fake.score.mockResolvedValue(scored(syl('四', 5, 4, 0.02)))
    const si = { ...sentence, words: [sentence.words[0]!, { text: '四', pinyin: 'si' }] }
    render(<ToneCheck sentence={si} recording={blob()} />)
    expect(await screen.findByText('四 si: bạn đọc thành thanh 4, cần thanh nhẹ')).toBeInTheDocument()
  })

  it('shows the good line when every tone is right', async () => {
    fake.state = { status: 'ready' }
    fake.score.mockResolvedValue(scored(syl('四', 4, 4, 0.9)))
    render(<ToneCheck sentence={sentence} recording={blob()} />)
    expect(await screen.findByText('Thanh điệu tốt!')).toBeInTheDocument()
  })

  it("a newer recording's result replaces an older one even if the older resolves last", async () => {
    fake.state = { status: 'ready' }
    const done: ((r: ScoreResult) => void)[] = []
    fake.score.mockImplementation(() => new Promise((r) => done.push(r)))
    const view = render(<ToneCheck sentence={sentence} recording={blob()} />)
    view.rerender(<ToneCheck sentence={sentence} recording={blob()} />)
    await act(async () => done[1]!(scored(syl('四', 4, 4, 0.9))))
    await act(async () => done[0]!(wrongSi))
    expect(screen.getByText('Thanh điệu tốt!')).toBeInTheDocument()
  })

  it('unmount while scoring: a late result is dropped without being judged', async () => {
    fake.state = { status: 'ready' }
    judge.spy.mockClear()
    let finish: (r: ScoreResult) => void = () => {}
    fake.score.mockReturnValue(new Promise((r) => (finish = r)))
    render(<ToneCheck sentence={sentence} recording={blob()} />).unmount()
    await act(async () => finish(wrongSi))
    expect(judge.spy).not.toHaveBeenCalled()
  })

  it('a recording made while downloading is scored when ready', async () => {
    fake.state = { status: 'downloading', loaded: 1, total: 2 }
    fake.score.mockResolvedValue(wrongSi)
    render(<ToneCheck sentence={sentence} recording={blob()} />)
    expect(fake.score).not.toHaveBeenCalled()
    setState({ status: 'ready' })
    expect(await screen.findByLabelText('四 sai thanh')).toBeInTheDocument()
  })

  it('score() rejecting shows the scoring-error line', async () => {
    fake.state = { status: 'ready' }
    fake.score.mockRejectedValue(new Error('x'))
    render(<ToneCheck sentence={sentence} recording={blob()} />)
    expect(await screen.findByText('Lần này chưa chấm được, thử ghi lại.')).toBeInTheDocument()
  })

  it('failed/memory shows the memory line and Retry calls load()', async () => {
    fake.state = { status: 'failed', reason: 'memory' }
    render(<ToneCheck sentence={sentence} recording={undefined} />)
    expect(screen.getByText('Máy này có thể không đủ bộ nhớ để chấm.')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(fake.load).toHaveBeenCalledOnce()
  })
})
