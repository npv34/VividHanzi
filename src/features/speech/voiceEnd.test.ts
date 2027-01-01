import { describe, expect, it } from 'vitest'
import { createVoiceEnd, trimToVoice } from './voiceEnd.ts'

const RATE = 16_000
/** `seconds` of a tone at a loudness of `amplitude`; of noise without `hz`. */
function sound(seconds: number, amplitude: number, hz?: number): Float32Array {
  let seed = 7
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
  return Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => amplitude * (hz ? Math.sin((2 * Math.PI * hz * i) / RATE) : noise()))
}
const quiet = (seconds: number) => sound(seconds, 0.0005)
const voice = (seconds: number) => sound(seconds, 0.2, 200)

/** Pushes the sounds one after the other, in the small pieces a microphone gives. */
function hear(...sounds: Float32Array[]) {
  const end = createVoiceEnd()
  for (const all of sounds) for (let at = 0; at < all.length; at += 1365) end.push(all.subarray(at, at + 1365))
  return end
}

describe('createVoiceEnd', () => {
  it('ends after 1.2 seconds of silence, not before', () => {
    expect(hear(quiet(0.3), voice(1), quiet(1.05)).state()).toBe('listening')
    expect(hear(quiet(0.3), voice(1), quiet(1.3)).state()).toBe('ended')
  })

  it('ends also when the learner speaks from the very first moment', () => {
    expect(hear(voice(1.5), quiet(1.3)).state()).toBe('ended')
  })

  it('waits longer, up to 2.5 seconds, for a sentence not finished', () => {
    const end = hear(quiet(0.3), voice(1), quiet(2.3))
    expect(end.state(true)).toBe('listening')
    expect(hear(quiet(0.3), voice(1), quiet(2.6)).state(true)).toBe('ended')
  })

  it('a pause between words does not end it', () => {
    const end = createVoiceEnd()
    for (const piece of [quiet(0.3), voice(0.5), quiet(0.8), voice(0.5)]) {
      end.push(piece)
      expect(end.state()).toBe('listening')
    }
  })

  it('finds speech over steady noise, and its end', () => {
    const noise = (seconds: number) => sound(seconds, 0.03)
    expect(hear(noise(0.5), voice(1), noise(0.5)).spoke).toBe(true)
    expect(hear(noise(0.5), voice(1), noise(0.5)).state()).toBe('listening')
    expect(hear(noise(0.5), voice(1), noise(1.3)).state()).toBe('ended')
  })

  it('finds a voice only a little over the noise, and a quiet one in a quiet room', () => {
    const noise = (seconds: number) => sound(seconds, 0.03)
    // 8 dB over it
    const over = sound(1, 0.0617, 200)
    expect(hear(noise(0.5), over, noise(1.3)).state()).toBe('ended')
    expect(hear(sound(0.5, 0.0003), sound(1, 0.0035, 200), sound(1.3, 0.0003)).state()).toBe('ended')
  })

  it('six seconds without a voice is nothing: silence, steady noise, a click', () => {
    expect(hear(quiet(5.5)).state()).toBe('listening')
    expect(hear(quiet(6.1)).state()).toBe('nothing')
    expect(hear(sound(6.1, 0.03)).state()).toBe('nothing')
    expect(hear(quiet(3), sound(0.02, 0.5, 900), quiet(3.2)).state()).toBe('nothing')
  })

  it('the level follows the voice, from 0 to 1', () => {
    expect(hear(quiet(1)).level).toBeLessThan(0.2)
    const loud = hear(quiet(1), voice(0.3)).level
    expect(loud).toBeGreaterThan(0.6)
    expect(loud).toBeLessThanOrEqual(1)
  })
})

describe('trimToVoice', () => {
  const join = (...sounds: Float32Array[]) => Float32Array.from(sounds.flatMap((one) => [...one]))

  it('keeps the voice, its pauses and a little around it', () => {
    const kept = trimToVoice(join(quiet(1), voice(0.5), quiet(0.6), voice(0.5), quiet(2)))
    expect(kept.length / RATE).toBeCloseTo(1.6 + 0.32, 1)
  })

  it('is empty without a voice', () => {
    expect(trimToVoice(quiet(2))).toHaveLength(0)
  })
})
