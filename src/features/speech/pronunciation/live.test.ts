import { describe, expect, it, vi } from 'vitest'
import { bySyllable, createLiveReader } from './live.ts'
import type { ScoreResult } from './scorer.ts'
import type { PronunciationTarget } from './target.ts'

const target = (words: number) => ({ words: Array.from({ length: words }, (_, i) => ({ text: `w${i}` })) }) as unknown as PronunciationTarget
type Heard = { prob?: number; omitted?: boolean; end?: number }
const result = (...words: Heard[]): ScoreResult => ({ prob: 0.9, words: words.map(({ prob = 0.9, omitted = false, end = 0 }, i) => ({ text: `w${i}`, omitted, prob, start: 0, end, syllables: [] })) })
const second = new Float32Array(16_000)
const settle = () => new Promise<void>((resolve) => setTimeout(resolve))

/** A reader whose passes the test answers one by one; the clock only moves when told to. */
function setup(words: number) {
  let now = 0
  const passes: { samples: Float32Array; words: string[]; answer: (r: ScoreResult, tookMs?: number) => Promise<void>; fail: () => Promise<void> }[] = []
  const onLit = vi.fn()
  const reader = createLiveReader({
    target: target(words),
    now: () => now,
    onLit,
    score: (samples, part) =>
      new Promise((resolve, reject) => {
        passes.push({
          samples,
          words: part.words.map((word) => word.text),
          answer: (r, tookMs = 200) => ((now += tookMs), resolve(r), settle()),
          fail: () => (reject(new Error('x')), settle()),
        })
      }),
  })
  return { reader, passes, onLit, wait: (ms: number) => (now += ms) }
}

it('bySyllable makes each character a word of its own', () => {
  const syllable = (text: string) => ({ text, stress: null, tone: 3, tone_lexical: 3, tone_alts: [], phones: [] })
  const both = { ...target(0), words: [{ text: '你好', char_span: [0, 2], syllables: [syllable('你'), syllable('好')], alternatives: [] }] } as PronunciationTarget
  expect(bySyllable(both).words.map(({ text, syllables }) => [text, syllables.length])).toEqual([['你', 1], ['好', 1]])
})

describe('createLiveReader', () => {
  it('lights the words heard from the start; a later word alone does not count', async () => {
    const { reader, passes, onLit } = setup(4)
    reader.push(second)
    await passes[0]!.answer(result({}, { prob: 0.65 }, { omitted: true }, {}))
    expect(onLit).toHaveBeenLastCalledWith(2)
    expect(reader.lit).toBe(2)
  })

  it('a word it is not sure of ends the run', async () => {
    const { reader, passes, onLit } = setup(3)
    reader.push(second)
    await passes[0]!.answer(result({ prob: 0.59 }, {}, {}))
    expect(onLit).not.toHaveBeenCalled()
  })

  it('goes on after the lit words: the next six, and the sound from the end of the last one', async () => {
    const { reader, passes, wait } = setup(9)
    reader.push(second)
    expect(passes[0]!.words).toEqual(['w0', 'w1', 'w2', 'w3', 'w4', 'w5'])
    await passes[0]!.answer(result({ end: 0.3 }, { end: 0.52 }, { omitted: true }, { omitted: true }, { omitted: true }, { omitted: true }))
    wait(100)
    reader.push(second)
    expect(passes[1]!.words).toEqual(['w2', 'w3', 'w4', 'w5', 'w6', 'w7'])
    // Two seconds so far, cut 20 ms before 0.52
    expect(passes[1]!.samples).toHaveLength(32_000 - 8_000)
    await passes[1]!.answer(result({ end: 0.4 }))
    expect(reader.lit).toBe(3)
  })

  it('one pass at a time, at least a quarter of a second apart', async () => {
    const { reader, passes, wait } = setup(3)
    reader.push(second)
    reader.push(second)
    expect(passes).toHaveLength(1)
    await passes[0]!.answer(result({ omitted: true }), 100)
    reader.push(second)
    expect(passes).toHaveLength(1)
    wait(160)
    reader.push(second)
    expect(passes).toHaveLength(2)
  })

  it('two slow passes in a row switch it off, one does not', async () => {
    const { reader, passes } = setup(5)
    const none = result({ omitted: true })
    reader.push(second)
    await passes[0]!.answer(none, 1600)
    reader.push(second)
    await passes[1]!.answer(none, 300)
    reader.push(second)
    await passes[2]!.answer(none, 1600)
    expect(reader.working).toBe(true)
    reader.push(second)
    await passes[3]!.answer(none, 1600)
    expect(reader.working).toBe(false)
    reader.push(second)
    expect(passes).toHaveLength(4)
  })

  it('a failed pass is only skipped', async () => {
    const { reader, passes, wait } = setup(2)
    reader.push(second)
    await passes[0]!.fail()
    wait(300)
    reader.push(second)
    expect(passes).toHaveLength(2)
  })

  it('nothing lights after it is stopped, nor is anything asked once every word is lit', async () => {
    const stopped = setup(2)
    stopped.reader.push(second)
    stopped.reader.stop()
    await stopped.passes[0]!.answer(result({}, {}))
    expect(stopped.onLit).not.toHaveBeenCalled()

    const all = setup(1)
    all.reader.push(second)
    await all.passes[0]!.answer(result({}))
    all.wait(1000)
    all.reader.push(second)
    expect(all.passes).toHaveLength(1)
  })
})
