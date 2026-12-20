import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setUiLocale } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import type { ScoreResult, ScorerState } from '../../speech/pronunciation/scorer.ts'
import type { RecordPhase } from '../../speech/useVoiceRecording.ts'
import { PronunciationPractice } from './PronunciationPractice.tsx'

const fake = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  return { state: { status: 'ready', lang: 'zh' } as ScorerState, listeners, load: vi.fn(async () => {}), score: vi.fn(), installed: false }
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
vi.mock('../../speech/speech.ts', () => ({ speak: vi.fn() }))
const sound = vi.hoisted(() => vi.fn())
vi.mock('../../sounds/useFeedbackSound.ts', () => ({ useFeedbackSound: sound }))

const sentence: LessonSentence = { words: [{ text: '我', pinyin: 'wǒ' }, { text: '四', pinyin: 'sì' }, { text: '。' }], translation: { vi: '', en: '' } }
const syl = (text: string, e: number, h: number, p: number) => ({ text, tone_expected: e, tone_heard: h, tone_prob: p })
const scored = (si: ReturnType<typeof syl>, prob = 0.9): ScoreResult => ({
  prob,
  words: [
    { text: '我', omitted: false, syllables: [syl('我', 3, 3, 0.9)] },
    { text: '四', omitted: false, syllables: [si] },
  ],
})

/** A stand-in for useVoiceRecording's result, re-rendered by each test. */
const rec = (phase: RecordPhase, blob?: Blob) => ({ phase, micBlocked: false, blob, record: vi.fn(async () => undefined), stop: vi.fn(async () => {}), left: { current: false } })
const own = <button type="button">mine</button>

beforeEach(() => {
  fake.state = { status: 'ready', lang: 'zh' }
  fake.installed = false
  fake.score.mockReset()
  fake.load.mockClear()
  setUiLocale('en')
})
afterEach(() => setUiLocale('en'))

describe('PronunciationPractice', () => {
  it('ready: tip and Tap to start; recording: Listening and a Stop button', async () => {
    const r = rec('idle')
    const view = render(<PronunciationPractice sentence={sentence} rec={r} readyTip="Keep it level." ownVoice={own} />)
    expect(screen.getByText('Tip: Keep it level.')).toBeInTheDocument()
    expect(screen.getByText('Tap to start')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'mine' })).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Record' }))
    expect(r.record).toHaveBeenCalledOnce()
    view.rerender(<PronunciationPractice sentence={sentence} rec={rec('recording')} />)
    expect(screen.getByText('Listening… tap to stop')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
  })

  it('analysing right after Stop, then Correct with a chime, my voice and a mic to say it again', async () => {
    const user = userEvent.setup()
    let resolve!: (r: ScoreResult) => void
    fake.score.mockReturnValue(new Promise<ScoreResult>((r) => (resolve = r)))
    const recording = rec('recording')
    const view = render(<PronunciationPractice sentence={sentence} rec={recording} ownVoice={own} />)
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(recording.stop).toHaveBeenCalledOnce()
    expect(screen.getByText('Checking your pronunciation…')).toBeInTheDocument()
    const done = rec('idle', new Blob(['a']))
    view.rerender(<PronunciationPractice sentence={sentence} rec={done} ownVoice={own} />)
    expect(screen.getByText('Checking your pronunciation…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Record' })).toBeDisabled()
    await act(async () => resolve(scored(syl('四', 4, 4, 0.9))))
    // In the result frame, and announced by the live region
    expect(screen.getAllByText('Correct · Right tones').length).toBeGreaterThan(0)
    expect(sound).toHaveBeenCalledWith('correct')
    expect(screen.getByRole('button', { name: 'mine' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Say it again' }))
    expect(done.record).toHaveBeenCalledOnce()
  })

  it('mistakes: what was heard, a target from the expected tone, Try again records, Later dismisses', async () => {
    const user = userEvent.setup()
    fake.score.mockResolvedValue(scored(syl('四', 4, 1, 0.02)))
    const r = rec('idle', new Blob(['a']))
    render(<PronunciationPractice sentence={sentence} rec={r} ownVoice={own} />)
    expect((await screen.findAllByText('Almost — try again!')).length).toBeGreaterThan(0)
    expect(screen.getByText('四 sì: sounded like tone 1')).toBeInTheDocument()
    expect(screen.getByText('Target: Fall quickly and firmly.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Later' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(r.record).toHaveBeenCalledOnce()
    // A new try starts from ready, with my voice still there to compare
    expect(screen.getByText('Tap to start')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'mine' })).toBeInTheDocument()
  })

  it('without per-character results the target is the general one', async () => {
    fake.score.mockResolvedValue({ prob: 0.9, words: [{ text: '我四', omitted: false, syllables: [syl('我', 3, 1, 0.02)] }] })
    render(<PronunciationPractice sentence={sentence} rec={rec('idle', new Blob(['a']))} />)
    expect(await screen.findByText('Target: Listen to the model, then say each character slowly.')).toBeInTheDocument()
  })

  it('unclear offers Try again; a sentence the scorer cannot read stays ready with my voice', async () => {
    fake.score.mockResolvedValue(scored(syl('四', 4, 4, 0.9), 0.2))
    const view = render(<PronunciationPractice sentence={sentence} rec={rec('idle', new Blob(['a']))} />)
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
    const erhua: LessonSentence = { words: [{ text: '花儿', pinyin: 'huā r' }], translation: { vi: '', en: '' } }
    view.rerender(<PronunciationPractice sentence={erhua} rec={rec('idle', new Blob(['b']))} ownVoice={own} />)
    expect(screen.getByText('Tap to start')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'mine' })).toBeInTheDocument()
    expect(screen.queryByText('Checking your pronunciation…')).not.toBeInTheDocument()
  })

  it('model not installed: after a recording the offer shows and the mic stays usable', () => {
    fake.state = { status: 'idle' }
    render(<PronunciationPractice word sentence={sentence} rec={rec('idle', new Blob(['a']))} ownVoice={own} />)
    expect(screen.getByRole('button', { name: /Download/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'mine' })).toBeInTheDocument()
  })

  it('shows a ✓/✗ chip for each character, for a word too', async () => {
    fake.score.mockResolvedValue(scored(syl('四', 4, 1, 0.02)))
    render(<PronunciationPractice word sentence={sentence} rec={rec('idle', new Blob(['a']))} />)
    expect(await screen.findByRole('listitem', { name: '我 right' })).toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: '四 wrong tone' })).toBeInTheDocument()
  })

  it('correct: one title line, the model and my voice side by side with the score, and a big mic to record again', async () => {
    fake.score.mockResolvedValue(scored(syl('四', 4, 4, 0.9), 0.956))
    render(<PronunciationPractice sentence={sentence} rec={rec('idle', new Blob(['a']))} ownVoice={own} />)
    expect((await screen.findAllByText('Correct · Right tones')).length).toBeGreaterThan(0)
    expect(screen.getByText('Model')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Listen to the model' })).toBeInTheDocument()
    expect(screen.getByText('You')).toBeInTheDocument()
    expect(screen.getByText('96%')).toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: '四 right' })).toBeInTheDocument()
    expect(screen.getByText('Tap to record again')).toBeInTheDocument()
  })

  it('recording shows a ring that runs for the longest recording', () => {
    const view = render(<PronunciationPractice sentence={sentence} rec={rec('recording')} />)
    expect(view.container.querySelector('[data-record-ring]')).toHaveStyle({ animationDuration: '15000ms' })
  })

  it('lets a tap through the ring to the Stop button under it', () => {
    const view = render(<PronunciationPractice sentence={sentence} rec={rec('recording')} />)
    // The ring is drawn over the button: taps that land on it must reach Stop (it did not on phones)
    expect(view.container.querySelector('[data-record-ring]')!.closest('svg')).toHaveClass('pointer-events-none')
  })

  it('a new recording does not show the old verdict while it is checked', async () => {
    fake.score.mockResolvedValueOnce(scored(syl('四', 4, 1, 0.02))).mockReturnValueOnce(new Promise(() => {}))
    const view = render(<PronunciationPractice sentence={sentence} rec={rec('idle', new Blob(['a']))} />)
    await screen.findByText('Almost — try again!')
    view.rerender(<PronunciationPractice sentence={sentence} rec={rec('idle', new Blob(['b']))} />)
    expect(screen.queryByText('Almost — try again!')).not.toBeInTheDocument()
    expect(screen.getByText('Checking your pronunciation…')).toBeInTheDocument()
  })

  it('leaving mid-check ignores the late verdict', async () => {
    let resolve!: (r: ScoreResult) => void
    fake.score.mockReturnValue(new Promise<ScoreResult>((r) => (resolve = r)))
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const view = render(<PronunciationPractice sentence={sentence} rec={rec('idle', new Blob(['a']))} />)
    view.unmount()
    await act(async () => resolve(scored(syl('四', 4, 4, 0.9))))
    expect(error).not.toHaveBeenCalled()
    error.mockRestore()
  })

  it('downloading shows the percent (no NaN on a cache hit); an installed checker loads by itself', () => {
    fake.state = { status: 'downloading', loaded: 38, total: 76 }
    const view = render(<PronunciationPractice sentence={sentence} rec={rec('idle')} />)
    expect(screen.getByText('Downloading the checker… 50%')).toBeInTheDocument()
    fake.state = { status: 'downloading', loaded: 0, total: 0 }
    view.rerender(<PronunciationPractice sentence={sentence} rec={rec('idle')} />)
    expect(screen.queryByRole('progressbar')).toBeNull()
    view.unmount()
    fake.state = { status: 'idle' }
    fake.installed = true
    render(<PronunciationPractice sentence={sentence} rec={rec('idle')} />)
    expect(fake.load).toHaveBeenCalledOnce()
  })

  it('marks a tone change: 你 written 3, needed 2', async () => {
    const ni: LessonSentence = { words: [{ text: '你', pinyin: 'nǐ' }], translation: { vi: '', en: '' } }
    fake.score.mockResolvedValue({ prob: 0.9, words: [{ text: '你', omitted: false, syllables: [syl('你', 2, 3, 0.02)] }] })
    render(<PronunciationPractice sentence={ni} rec={rec('idle', new Blob(['a']))} />)
    expect(await screen.findByText('你 nǐ: sounded like tone 3 (tone change)')).toBeInTheDocument()
    expect(screen.getByText('Target: Rise from mid to high, like asking a question.')).toBeInTheDocument()
  })

  it('keeps one live region that announces each state and the verdict', async () => {
    let resolve!: (r: ScoreResult) => void
    fake.score.mockReturnValue(new Promise<ScoreResult>((r) => (resolve = r)))
    const { container, rerender } = render(<PronunciationPractice sentence={sentence} rec={rec('recording')} />)
    const live = () => container.querySelectorAll('[aria-live]')
    expect(live()).toHaveLength(1)
    const region = live()[0]!
    expect(region).toHaveTextContent('Listening… tap to stop')
    rerender(<PronunciationPractice sentence={sentence} rec={rec('idle', new Blob(['a']))} />)
    expect(region).toHaveTextContent('Checking your pronunciation…')
    await act(async () => resolve(scored(syl('四', 4, 1, 0.02))))
    expect(live()).toHaveLength(1)
    expect(live()[0]).toBe(region)
    expect(region).toHaveTextContent('Almost — try again!')
    expect(region).toHaveTextContent('四 sì: sounded like tone 1')
  })

  it('announces a failed checker download', () => {
    fake.state = { status: 'failed', reason: 'download' }
    const { container } = render(<PronunciationPractice sentence={sentence} rec={rec('idle')} />)
    expect(container.querySelector('[aria-live]')).toHaveTextContent("Couldn't download the checker.")
  })

  it('a scoring error offers Try again', async () => {
    fake.score.mockRejectedValue(new Error('x'))
    const r = rec('idle', new Blob(['a']))
    render(<PronunciationPractice sentence={sentence} rec={r} />)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Try again' }))
    expect(r.record).toHaveBeenCalledOnce()
  })

  it('hides my voice while the microphone is opening', () => {
    fake.score.mockReturnValue(new Promise(() => {}))
    render(<PronunciationPractice sentence={sentence} rec={rec('starting', new Blob(['a']))} ownVoice={own} />)
    expect(screen.queryByRole('button', { name: 'mine' })).not.toBeInTheDocument()
  })

  it('a blocked microphone on Try again does not bring the old verdict back', async () => {
    fake.score.mockResolvedValue(scored(syl('四', 4, 1, 0.02)))
    const recorded = new Blob(['a'])
    const view = render(<PronunciationPractice sentence={sentence} rec={rec('idle', recorded)} />)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Try again' }))
    view.rerender(<PronunciationPractice sentence={sentence} rec={{ ...rec('idle', recorded), micBlocked: true }} />)
    expect(screen.queryByText('Almost — try again!')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('Later puts focus back on the microphone', async () => {
    fake.score.mockResolvedValue(scored(syl('四', 4, 1, 0.02)))
    render(<PronunciationPractice sentence={sentence} rec={rec('idle', new Blob(['a']))} />)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Later' }))
    expect(screen.getByRole('button', { name: 'Record' })).toHaveFocus()
  })

  describe('a Korean sentence', () => {
    const korean: LessonSentence = { words: [{ text: '주말에', base: '주말' }, { text: ' ' }, { text: '영화를' }, { text: ' ' }, { text: '봐요' }, { text: '.' }], translation: { vi: '' } }
    const word = (text: string, score: number) => ({ text, omitted: false, score, syllables: [] })

    it('loads the Korean checker in place of the Chinese one when the learner records, not before', async () => {
      fake.installed = true
      const r = rec('idle')
      render(<PronunciationPractice sentence={korean} rec={r} />)
      expect(fake.load).not.toHaveBeenCalled()
      await userEvent.setup().click(screen.getByRole('button', { name: 'Record' }))
      expect(fake.load).toHaveBeenCalledWith('ko')
    })

    it('loads the Korean checker by itself when none is loaded yet', () => {
      fake.installed = true
      fake.state = { status: 'idle' }
      render(<PronunciationPractice sentence={korean} rec={rec('idle')} />)
      expect(fake.load).toHaveBeenCalledWith('ko')
    })

    it('is scored as Korean and shows each word, the unclear ones to say again', async () => {
      fake.state = { status: 'ready', lang: 'ko' }
      fake.score.mockResolvedValue({ prob: 0.76, words: [word('주말에', 4), word('영화를', 10), word('봐요', 9)] })
      render(<PronunciationPractice sentence={korean} rec={rec('idle', new Blob(['a']))} ownVoice={own} />)
      expect((await screen.findAllByText('Almost — try again!')).length).toBeGreaterThan(0)
      expect(fake.score.mock.calls[0]![1]).toMatchObject({ lang: 'ko', text: '주말에 영화를 봐요.' })
      expect(screen.getByRole('listitem', { name: '주말에 not clear' })).toBeInTheDocument()
      expect(screen.getByRole('listitem', { name: '영화를 right' })).toBeInTheDocument()
      expect(screen.getByText('76%')).toBeInTheDocument()
      expect(screen.getByText('"주말에" was not clear')).toBeInTheDocument()
      expect(screen.getByText('Target: Listen to the model, then say each syllable slowly and clearly.')).toBeInTheDocument()
    })

    it('waits for the Korean checker while the Chinese one is loaded', () => {
      render(<PronunciationPractice sentence={korean} rec={rec('idle', new Blob(['a']))} />)
      expect(fake.score).not.toHaveBeenCalled()
    })
  })
})
