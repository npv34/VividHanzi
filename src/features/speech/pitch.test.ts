import { describe, expect, it } from 'vitest'
import { pitchTrack, sliceOf, toneCurve } from './pitch.ts'

const RATE = 16_000
/** A voice going from one pitch to another: a few harmonics, as in speech. */
function glide(seconds: number, from: number, to = from): Float32Array {
  let phase = 0
  return Float32Array.from({ length: seconds * RATE }, (_, i) => {
    phase += (2 * Math.PI * (from + ((to - from) * i) / (seconds * RATE))) / RATE
    return 0.2 * Math.sin(phase) + 0.1 * Math.sin(2 * phase) + 0.05 * Math.sin(3 * phase)
  })
}

describe('pitchTrack', () => {
  it.each([110, 200, 320])('hears %i Hz', (hz) => {
    const heard = pitchTrack(glide(0.3, hz))
    expect(heard.length).toBeGreaterThan(20)
    heard.forEach((f) => expect(Math.abs(f - hz) / hz).toBeLessThan(0.02))
  })

  it('has no pitch in silence or noise', () => {
    let seed = 7
    const noise = Float32Array.from({ length: RATE / 2 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.4)
    expect(pitchTrack(new Float32Array(RATE / 2)).every((f) => f === 0)).toBe(true)
    expect(pitchTrack(noise).filter((f) => f > 0).length).toBeLessThan(5)
  })
})

describe('toneCurve', () => {
  it('a falling voice falls, in semitones around the usual pitch of the speaker', () => {
    const curve = toneCurve(pitchTrack(glide(0.4, 300, 150)), 0, 0.4, 212)
    expect(curve[0]!.at).toBeLessThan(0.1)
    expect(curve.at(-1)!.at).toBeGreaterThan(0.8)
    expect(curve[0]!.semitones).toBeGreaterThan(4)
    expect(curve.at(-1)!.semitones).toBeLessThan(-3)
  })

  it('gives nothing with too little voice to draw', () => {
    expect(toneCurve([0, 0, 200, 200, 200, 200, 0], 0, 0.07, 200)).toEqual([])
  })

  it('leaves out a jump to another octave', () => {
    const curve = toneCurve([200, 200, 200, 400, 200, 200, 200, 200], 0, 0.08, 200)
    expect(curve.every(({ semitones }) => Math.abs(semitones) < 1)).toBe(true)
  })
})

describe('sliceOf', () => {
  const said = [{ start: 0.1, end: 0.2 }, { start: 0.4, end: 0.5 }, { start: 0.9, end: 1 }]
  it('goes half way into the gaps around a syllable', () => {
    expect(sliceOf(said, 1, 2)).toEqual([expect.closeTo(0.3), expect.closeTo(0.7)])
  })
  it('the first and the last keep a little around them, not the silence of the whole recording', () => {
    expect(sliceOf(said, 0, 2)).toEqual([0, expect.closeTo(0.3)])
    expect(sliceOf(said, 2, 2)).toEqual([expect.closeTo(0.7), expect.closeTo(1.25)])
    expect(sliceOf(said, 2, 1.1)[1]).toBe(1.1)
  })
})
