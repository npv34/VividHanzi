import type { ScoreResult } from './scorer.ts'
import type { PronunciationTarget } from './target.ts'

/** The sound the microphone gives, and the checker takes. */
const RATE = 16_000
/** The words asked about in one pass: fewer are quicker, and nobody reads six words between two passes. */
const AHEAD = 6
const BETWEEN_PASSES_MS = 250
/** Too little sound to hear a syllable in. */
const SHORTEST_S = 0.4
/** The word was said; whether it was said well waits for the whole recording. At 0.5, another sentence lit a character. Set with synthetic voices. */
const HEARD_FROM = 0.6
/** The next pass starts this much before the end of the last word heard, which may still ring. */
const OVERLAP_S = 0.02
const SLOW_MS = 1500

/** Each syllable as a word of its own: characters then light one by one, and a long example given as one word lights too. */
export const bySyllable = (target: PronunciationTarget): PronunciationTarget => ({
  ...target,
  words: target.words.flatMap((word) => word.syllables.map((syllable) => ({ ...word, text: syllable.text, syllables: [syllable] }))),
})

type LiveReaderOptions = {
  target: PronunciationTarget
  score: (samples: Float32Array, target: PronunciationTarget) => Promise<ScoreResult>
  onLit: (words: number) => void
  now?: () => number
}

/**
 * Follows a sentence while it is read: checks what was said so far, again and again, and lights the
 * words heard from the start on. A word further on does not count alone: the checker sometimes hears one that was not said yet.
 */
export function createLiveReader({ target, score, onLit, now = () => performance.now() }: LiveReaderOptions) {
  // The sound not accounted for yet: from just before the end of the last lit word
  let pending = new Float32Array(0)
  let lit = 0
  let busy = false
  let stopped = false
  let slowInARow = 0
  let nextAt = 0

  const working = () => slowInARow < 2

  const pass = async () => {
    busy = true
    const startedAt = now()
    nextAt = startedAt + BETWEEN_PASSES_MS
    try {
      const { words } = await score(pending.slice(), { ...target, words: target.words.slice(lit, lit + AHEAD) })
      if (stopped) return
      slowInARow = now() - startedAt > SLOW_MS ? slowInARow + 1 : 0
      const stop = words.findIndex((word) => word.omitted || word.prob < HEARD_FROM)
      const heard = stop < 0 ? words.length : stop
      if (heard === 0) return
      pending = pending.slice(Math.max(0, Math.round((words[heard - 1]!.end - OVERLAP_S) * RATE)))
      lit += heard
      onLit(lit)
    } catch {
      // The next pass hears this part again
    } finally {
      busy = false
    }
  }

  return {
    push(samples: Float32Array) {
      if (stopped || !working()) return
      const all = new Float32Array(pending.length + samples.length)
      all.set(pending)
      all.set(samples, pending.length)
      pending = all
      if (!busy && lit < target.words.length && pending.length >= SHORTEST_S * RATE && now() >= nextAt) void pass()
    },
    stop() {
      stopped = true
    },
    get lit() {
      return lit
    },
    /** False once the device turned out too slow to follow. */
    get working() {
      return working()
    },
  }
}
