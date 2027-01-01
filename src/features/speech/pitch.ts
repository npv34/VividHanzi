const RATE = 16_000
/** 40 ms of sound decide each pitch, one every 10 ms. */
const WINDOW = 640
const HOP = 160
const HOP_S = HOP / RATE
/** Voices are between 75 and 500 Hz. */
const SHORTEST_LAG = RATE / 500
const LONGEST_LAG = Math.round(RATE / 75)
/** How alike a wave and the next one must be to be a voice. */
const VOICED_FROM = 0.6
const FEWEST_POINTS = 5
/** Around the first and last syllable of a recording, in seconds. */
const EDGE_S = 0.25

/** The pitch of a voice every 10 ms, in Hz; 0 where there is none. Sound is mono, 16 kHz. */
export function pitchTrack(samples: Float32Array): number[] {
  const track: number[] = []
  for (let at = 0; at + WINDOW + LONGEST_LAG < samples.length; at += HOP) {
    let energy = 0
    for (let i = at; i < at + WINDOW; i++) energy += samples[i]! ** 2
    track.push(energy / WINDOW < 1e-5 ? 0 : pitchAt(samples, at, energy))
  }
  return track
}

function pitchAt(samples: Float32Array, at: number, energy: number): number {
  const alike: number[] = []
  for (let lag = SHORTEST_LAG; lag <= LONGEST_LAG; lag++) {
    let both = 0
    let later = 0
    for (let i = at; i < at + WINDOW; i++) {
      const shifted = samples[i + lag]!
      both += samples[i]! * shifted
      later += shifted * shifted
    }
    alike.push(both / Math.sqrt(energy * later + 1e-12))
  }
  const best = Math.max(...alike)
  if (best < VOICED_FROM) return 0
  // Two and three waves later are as alike as one: the first good one is the pitch
  const first = alike.findIndex((value, i) => value > 0.9 * best && value >= (alike[i - 1] ?? -1) && value >= (alike[i + 1] ?? -1))
  return RATE / (SHORTEST_LAG + first)
}

/** The usual pitch of a speaker, over everything they said; undefined without a voice. */
export function usualPitch(track: readonly number[]): number | undefined {
  const voiced = track.filter((f) => f > 0).toSorted((a, b) => a - b)
  return voiced[Math.floor(voiced.length / 2)]
}

export interface CurvePoint {
  /** From 0 to 1 over the syllable. */
  at: number
  /** Above or below the speaker's usual pitch. */
  semitones: number
}

/** How the voice went between two moments (in seconds); empty when there is too little to draw. */
export function toneCurve(track: readonly number[], from: number, to: number, usual: number): CurvePoint[] {
  const voiced = track.flatMap((f, i) => (f > 0 && i * HOP_S >= from && i * HOP_S <= to ? [{ time: i * HOP_S, semitones: 12 * Math.log2(f / usual) }] : []))
  // A wave heard as two, or two as one, jumps an octave away from its neighbours
  const middle = voiced.map(({ semitones }) => semitones).toSorted((a, b) => a - b)[Math.floor(voiced.length / 2)] ?? 0
  const kept = voiced.filter(({ semitones }) => Math.abs(semitones - middle) < 9)
  if (kept.length < FEWEST_POINTS) return []
  const start = kept[0]!.time
  const length = Math.max(HOP_S, kept.at(-1)!.time - start)
  return kept.map(({ time, semitones }) => ({ at: (time - start) / length, semitones }))
}

/** When syllable `index` is heard: the checker marks only the core of each, so it reaches half way to its neighbours. */
export function sliceOf(said: readonly { start: number; end: number }[], index: number, duration: number): [from: number, to: number] {
  const { start, end } = said[index]!
  const before = said[index - 1]
  const after = said[index + 1]
  return [before ? (before.end + start) / 2 : Math.max(0, start - EDGE_S), after ? (end + after.start) / 2 : Math.min(duration, end + EDGE_S)]
}
