/** 20 ms at 16 kHz. */
const FRAME = 320
const FRAME_S = 0.02
/** Louder than the background by this much is a voice. */
const OVER_FLOOR_DB = 10
/** Quieter than this is silence, however quiet the room. */
const SILENCE_DB = -60
/** Shorter than this is a click or a knock, not a syllable. */
const SHORTEST_VOICE_FRAMES = 4

/** Silence that ends a recording, in seconds. */
const END_AFTER = 1.2
/** The same while the sentence is not finished: a learner who looks for the next word is not cut off. */
const END_AFTER_UNFINISHED = 2.5
/** Without any voice, the recording ends after this. */
const NOTHING_AFTER = 6

export interface VoiceEnd {
  /** Takes the next sound: mono, 16 kHz. */
  push(samples: Float32Array): void
  /** How loud it is right now, 0 to 1. */
  readonly level: number
  readonly spoke: boolean
  state(unfinished?: boolean): 'listening' | 'ended' | 'nothing'
}

/**
 * Tells when the learner has finished speaking. The background is measured over the whole
 * recording and every moment is judged again with it, so neither a noisy room nor speaking
 * from the first moment (before the background was heard) misleads it.
 * shortcut: a voice less than 10 dB over the noise is not found, upgrade to a voice model if classrooms need it.
 */
export function createVoiceEnd(): VoiceEnd {
  const loudness: number[] = []
  let rest = new Float32Array(0)

  const floor = () => Math.max(SILENCE_DB, loudness.toSorted((a, b) => a - b)[Math.floor(loudness.length / 10)] ?? SILENCE_DB)
  /** The moment the last voice ended, in frames; undefined when there was none. */
  const lastVoice = () => {
    const over = floor() + OVER_FLOOR_DB
    let run = 0
    let last: number | undefined
    loudness.forEach((db, i) => {
      run = db > over ? run + 1 : 0
      if (run >= SHORTEST_VOICE_FRAMES) last = i + 1
    })
    return last
  }

  return {
    push(samples) {
      const all = new Float32Array(rest.length + samples.length)
      all.set(rest)
      all.set(samples, rest.length)
      let at = 0
      for (; at + FRAME <= all.length; at += FRAME) {
        let sum = 0
        for (let i = at; i < at + FRAME; i++) sum += all[i]! ** 2
        loudness.push(10 * Math.log10(sum / FRAME + 1e-10))
      }
      rest = all.slice(at)
    },
    get level() {
      const now = loudness.at(-1)
      return now === undefined ? 0 : Math.min(1, Math.max(0, (now + 50) / 35))
    },
    get spoke() {
      return lastVoice() !== undefined
    },
    state(unfinished = false) {
      const last = lastVoice()
      if (last === undefined) return loudness.length * FRAME_S >= NOTHING_AFTER ? 'nothing' : 'listening'
      return (loudness.length - last) * FRAME_S >= (unfinished ? END_AFTER_UNFINISHED : END_AFTER) ? 'ended' : 'listening'
    },
  }
}
