import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setUiLocale } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import type { ScoreResult, ScorerState } from '../../speech/pronunciation/scorer.ts'
import type { RecordOptions, RecordPhase } from '../../speech/useVoiceRecording.ts'
import { PronunciationPractice } from './PronunciationPractice.tsx'

const fake = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  return { state: { status: 'ready', lang: 'zh' } as ScorerState, listeners, load: vi.fn(async () => {}), score: vi.fn(), scoreSamples: vi.fn(), installed: false }
})
vi.mock('../../speech/pronunciation/scorer.ts', () => ({
  scorer: {
    getState: () => fake.state,
    subscribe: (l: () => void) => (fake.listeners.add(l), () => fake.listeners.delete(l)),
    load: fake.load,
    score: fake.score,
    scoreSamples: fake.scoreSamples,
  },
  decodeRecording: () => new Promise(() => {}),
  wasInstalled: () => fake.installed,
}))
vi.mock('../../speech/speech.ts', () => ({ speak: vi.fn() }))
const sound = vi.hoisted(() => vi.fn())
vi.mock('../../sounds/useFeedbackSound.ts', () => ({ useFeedbackSound: sound }))

const sentence: LessonSentence = { words: [{ text: '我', pinyin: 'wǒ' }, { text: '四', pinyin: 'sì' }, { text: '。' }], translation: { vi: '', en: '' } }
const syl = (text: string, e: number, h: number, p: number) => ({ text, tone_expected: e, tone_heard: h, tone_prob: p, start: 0, end: 0 })
const scored = (si: ReturnType<typeof syl>, prob = 0.9): ScoreResult => ({
  prob,
  words: [
    { text: '我', prob: 0.9, start: 0, end: 0, omitted: false, syllables: [syl('我', 3, 3, 0.9)] },
    { text: '四', prob: 0.9, start: 0, end: 0, omitted: false, syllables: [si] },
  ],
})

/** A stand-in for useVoiceRecording's result, re-rendered by each test. */
const rec = (phase: RecordPhase, blob?: Blob) => ({ phase, micBlocked: false, blob, level: 0.5, heardNothing: false, record: vi.fn(async () => undefined), stop: vi.fn(async () => {}), left: { current: false } })
const own = { playing: false, play: vi.fn(), pause: vi.fn() }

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
    const view = render(<PronunciationPractice sentence={sentence} rec={r} readyTip="Keep it level." />)
    expect(screen.getByText('Tip: Keep it level.')).toBeInTheDocument()
    expect(screen.getByText('It stops when you finish')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'My voice' })).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tap to speak' }))
    expect(r.record).toHaveBeenCalledOnce()
    view.rerender(<PronunciationPractice sentence={sentence} rec={rec('recording')} />)
    expect(screen.getByText('Listening, it stops when you finish')).toBeInTheDocument()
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
    view.rerender(<PronunciationPractice sentence={sentence} rec={rec('stopping')} ownVoice={own} />)
    expect(screen.getByText('Checking your pronunciation…')).toBeInTheDocument()
    const done = rec('idle', new Blob(['a']))
    view.rerender(<PronunciationPractice sentence={sentence} rec={done} ownVoice={own} />)
    expect(screen.getByText('Checking your pronunciation…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tap to speak' })).toBeDisabled()
    await act(async () => resolve(scored(syl('四', 4, 4, 0.9))))
    // In the result frame, and announced by the live region
    expect(screen.getAllByText('The whole sentence is right!').length).toBeGreaterThan(0)
    expect(sound).toHaveBeenCalledWith('correct')
    expect(screen.getByRole('button', { name: 'My voice' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Say it again' }))
    expect(done.record).toHaveBeenCalledOnce()
  })

  it('mistakes: what was heard, a target from the expected tone, Try again records, Later dismisses', async () => {
    const user = userEvent.setup()
    fake.score.mockResolvedValue(scored(syl('四', 4, 1, 0.02)))
    const r = rec('idle', new Blob(['a']))
    render(<PronunciationPractice sentence={sentence} rec={r} ownVoice={own} />)
    expect((await screen.findAllByText('Almost: 1 of 2 characters')).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Practise 四' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Later' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(r.record).toHaveBeenCalledOnce()
    // A new try starts from ready, with my voice still there to compare
    expect(screen.getByText('It stops when you finish')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'My voice' })).toBeInTheDocument()
  })

  it('without per-character results there is no character to practise, only the whole again', async () => {
    fake.score.mockResolvedValue({ prob: 0.9, words: [{ text: '我四', prob: 0.9, start: 0, end: 0, omitted: false, syllables: [syl('我', 3, 1, 0.02)] }] })
    render(<PronunciationPractice sentence={sentence} rec={rec('idle', new Blob(['a']))} />)
    expect((await screen.findAllByText('Almost — try again!')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /Practise/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('characters light as they are heard, and the verdict takes their place', async () => {
    fake.scoreSamples.mockResolvedValue({ prob: 0.5, words: [{ text: '我', prob: 0.9, start: 0, end: 0.2, omitted: false, syllables: [] }, { text: '四', prob: 0, start: 0, end: 0, omitted: true, syllables: [] }] })
    const r = rec('idle')
    const view = render(<PronunciationPractice sentence={sentence} rec={r} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tap to speak' }))
    const options = (r.record.mock.calls as unknown as [RecordOptions][])[0]![0]
    view.rerender(<PronunciationPractice sentence={sentence} rec={rec('recording')} />)
    expect(screen.getByText('我').closest('[data-heard]')).toBeNull()
    await act(async () => options.onSamples!(new Float32Array(16_000)))
    expect(screen.getByText('我').closest('[data-heard]')).not.toBeNull()
    expect(screen.getByText('四').closest('[data-heard]')).toBeNull()
    // The rest is still to come: a pause may be longer
    expect(options.unfinished!()).toBe(true)
  })

  it('unclear offers Try again; a sentence the scorer cannot read stays ready with my voice', async () => {
    fake.score.mockResolvedValue(scored(syl('四', 4, 4, 0.9), 0.2))
    const view = render(<PronunciationPractice sentence={sentence} rec={rec('idle', new Blob(['a']))} />)
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
    const erhua: LessonSentence = { words: [{ text: '花儿', pinyin: 'huā r' }], translation: { vi: '', en: '' } }
    view.rerender(<PronunciationPractice sentence={erhua} rec={rec('idle', new Blob(['b']))} ownVoice={own} />)
    expect(screen.getByText('It stops when you finish')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'My voice' })).toBeInTheDocument()
    expect(screen.queryByText('Checking your pronunciation…')).not.toBeInTheDocument()
  })

  it('model not installed: after a recording the offer shows and the mic stays usable', () => {
    fake.state = { status: 'idle' }
    render(<PronunciationPractice word sentence={sentence} rec={rec('idle', new Blob(['a']))} ownVoice={own} />)
    expect(screen.getByRole('button', { name: /Download/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tap to speak' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'My voice' })).toBeInTheDocument()
  })

  it('the word is the result: each character says how it was said, and the wrong one is underlined', async () => {
    fake.score.mockResolvedValue(scored(syl('四', 4, 1, 0.02)))
    render(<PronunciationPractice word sentence={sentence} rec={rec('idle', new Blob(['a']))} />)
    const wrong = await screen.findByText('wrong tone')
    expect(wrong.parentElement).toHaveTextContent('sì四wrong tone')
    expect(wrong.parentElement).toHaveClass('border-danger')
    expect(screen.getByText('right').parentElement).toHaveTextContent('wǒ我right')
  })

  it('a right word: one title, the model and my voice, and no percent', async () => {
    fake.score.mockResolvedValue(scored(syl('四', 4, 4, 0.9), 0.956))
    render(<PronunciationPractice word sentence={sentence} rec={rec('idle', new Blob(['a']))} ownVoice={own} />)
    expect((await screen.findAllByText('Correct · Right tones')).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Listen to the model' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'My voice' })).toBeInTheDocument()
    expect(screen.getAllByText('right')).toHaveLength(2)
    expect(screen.queryByText(/%/)).not.toBeInTheDocument()
  })

  it('says when nothing was heard, and the microphone is ready again', () => {
    render(<PronunciationPractice sentence={sentence} rec={{ ...rec('idle'), heardNothing: true }} />)
    expect(screen.getByText("We didn't hear you. Tap to try again.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tap to speak' })).toBeEnabled()
  })

  it('keeps focus on the microphone through its states, and takes none from elsewhere', async () => {
    const view = render(<PronunciationPractice sentence={sentence} rec={rec('idle')} />)
    expect(document.body).toHaveFocus()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tap to speak' }))
    view.rerender(<PronunciationPractice sentence={sentence} rec={rec('recording')} />)
    expect(screen.getByRole('button', { name: 'Stop' })).toHaveFocus()
  })

  it('a new recording does not show the old verdict while it is checked', async () => {
    fake.score.mockResolvedValueOnce(scored(syl('四', 4, 1, 0.02))).mockReturnValueOnce(new Promise(() => {}))
    const view = render(<PronunciationPractice sentence={sentence} rec={rec('idle', new Blob(['a']))} />)
    await screen.findByText('Almost: 1 of 2 characters')
    view.rerender(<PronunciationPractice sentence={sentence} rec={rec('idle', new Blob(['b']))} />)
    expect(screen.queryByText('Almost: 1 of 2 characters')).not.toBeInTheDocument()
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
    fake.score.mockResolvedValue({ prob: 0.9, words: [{ text: '你', prob: 0.9, start: 0, end: 0, omitted: false, syllables: [syl('你', 2, 3, 0.02)] }] })
    render(<PronunciationPractice sentence={ni} rec={rec('idle', new Blob(['a']))} />)
    expect(await screen.findByText(/你 nǐ: sounded like tone 3 \(tone change\)/)).toBeInTheDocument()
  })

  it('keeps one live region that announces each state and the verdict', async () => {
    let resolve!: (r: ScoreResult) => void
    fake.score.mockReturnValue(new Promise<ScoreResult>((r) => (resolve = r)))
    const { container, rerender } = render(<PronunciationPractice sentence={sentence} rec={rec('recording')} />)
    const live = () => container.querySelectorAll('[aria-live]')
    expect(live()).toHaveLength(1)
    const region = live()[0]!
    expect(region).toHaveTextContent('Listening, it stops when you finish')
    rerender(<PronunciationPractice sentence={sentence} rec={rec('idle', new Blob(['a']))} />)
    expect(region).toHaveTextContent('Checking your pronunciation…')
    await act(async () => resolve(scored(syl('四', 4, 1, 0.02))))
    expect(live()).toHaveLength(1)
    expect(live()[0]).toBe(region)
    expect(region).toHaveTextContent('Almost: 1 of 2 characters')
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
    expect(screen.queryByRole('button', { name: 'My voice' })).not.toBeInTheDocument()
  })

  it('a blocked microphone on Try again does not bring the old verdict back', async () => {
    fake.score.mockResolvedValue(scored(syl('四', 4, 1, 0.02)))
    const recorded = new Blob(['a'])
    const view = render(<PronunciationPractice sentence={sentence} rec={rec('idle', recorded)} />)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Try again' }))
    view.rerender(<PronunciationPractice sentence={sentence} rec={{ ...rec('idle', recorded), micBlocked: true }} />)
    expect(screen.queryByText('Almost: 1 of 2 characters')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('Later puts focus back on the microphone', async () => {
    fake.score.mockResolvedValue(scored(syl('四', 4, 1, 0.02)))
    render(<PronunciationPractice sentence={sentence} rec={rec('idle', new Blob(['a']))} />)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Later' }))
    expect(screen.getByRole('button', { name: 'Tap to speak' })).toHaveFocus()
  })

  describe('a Korean sentence', () => {
    const korean: LessonSentence = { words: [{ text: '주말에', base: '주말' }, { text: ' ' }, { text: '영화를' }, { text: ' ' }, { text: '봐요' }, { text: '.' }], translation: { vi: '' } }
    const word = (text: string, score: number) => ({ text, prob: 0.9, start: 0, end: 0, omitted: false, score, syllables: [] })

    it('loads the Korean checker in place of the Chinese one when the learner records, not before', async () => {
      fake.installed = true
      const r = rec('idle')
      render(<PronunciationPractice sentence={korean} rec={r} />)
      expect(fake.load).not.toHaveBeenCalled()
      await userEvent.setup().click(screen.getByRole('button', { name: 'Tap to speak' }))
      expect(fake.load).toHaveBeenCalledWith('ko')
      // And is not followed while reading
      expect(r.record).toHaveBeenCalledWith({ unfinished: expect.any(Function) })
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
      expect((await screen.findAllByText('Almost: 2 of 3 words')).length).toBeGreaterThan(0)
      expect(fake.score.mock.calls[0]![1]).toMatchObject({ lang: 'ko', text: '주말에 영화를 봐요.' })
      expect(screen.getByText('주말에').closest('[class*=border-b-4]')).toHaveClass('border-danger')
      expect(screen.getByText('not clear')).toBeInTheDocument()
      expect(screen.getByText('영화를').closest('[class*=border-b-4]')).toHaveClass('text-success')
      expect(screen.getByRole('button', { name: 'Practise 주말에' })).toBeInTheDocument()
      })

    it('waits for the Korean checker while the Chinese one is loaded', () => {
      render(<PronunciationPractice sentence={korean} rec={rec('idle', new Blob(['a']))} />)
      expect(fake.score).not.toHaveBeenCalled()
    })
  })
})
