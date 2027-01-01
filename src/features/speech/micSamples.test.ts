import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDownsampler, listenToStream } from './micSamples.ts'

afterEach(() => vi.unstubAllGlobals())

describe('createDownsampler', () => {
  it.each([48_000, 44_100])('gives a second of 16 kHz for a second at %i Hz, whatever the pieces', (rate) => {
    const downsample = createDownsampler(rate)
    const input = Float32Array.from({ length: rate }, (_, i) => Math.sin((2 * Math.PI * 200 * i) / rate))
    const out: number[] = []
    for (let at = 0; at < rate; at += 4096) out.push(...downsample(input.subarray(at, at + 4096)))
    expect(Math.abs(out.length - 16_000)).toBeLessThanOrEqual(1)
    // Still 200 Hz: a quarter of a wave in, it is at its top
    expect(out[20]).toBeGreaterThan(0.95)
  })
})

describe('listenToStream', () => {
  it('without Web Audio does nothing, and can still be stopped', () => {
    vi.stubGlobal('AudioContext', undefined)
    expect(() => listenToStream({} as MediaStream, vi.fn())()).not.toThrow()
  })
})
