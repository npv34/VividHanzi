import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playSound, resetSoundsForTests } from './sounds.ts'

interface FakeOscillator {
  frequency: { value: number; setValueAtTime: (v: number) => void }
  starts: number[]
  stops: number[]
}

let contexts: FakeContext[]

class FakeContext {
  state: 'running' | 'suspended' = 'running'
  currentTime = 10
  destination = {}
  oscillators: FakeOscillator[] = []
  resume = vi.fn(async () => {
    this.state = 'running'
  })
  constructor() {
    contexts.push(this)
  }
  createOscillator() {
    const osc = {
      type: 'sine',
      frequency: {
        value: 0,
        setValueAtTime(v: number) {
          osc.frequency.value = v
        },
      },
      starts: [] as number[],
      stops: [] as number[],
      connect: () => {},
      start(at: number) {
        osc.starts.push(at)
      },
      stop(at: number) {
        osc.stops.push(at)
      },
    }
    this.oscillators.push(osc)
    return osc
  }
  createGain() {
    return {
      gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect: () => {},
    }
  }
}

beforeEach(() => {
  contexts = []
  resetSoundsForTests()
  vi.stubGlobal('AudioContext', FakeContext)
})
afterEach(() => vi.unstubAllGlobals())

const last = () => contexts.at(-1)!
const span = (c: FakeContext) => Math.max(...c.oscillators.flatMap((o) => o.stops)) - Math.min(...c.oscillators.flatMap((o) => o.starts))

describe('playSound', () => {
  it('plays correct as two rising notes', () => {
    playSound('correct')
    const [a, b] = last().oscillators
    expect(last().oscillators).toHaveLength(2)
    expect(b!.frequency.value).toBeGreaterThan(a!.frequency.value)
    expect(b!.starts[0]).toBeGreaterThan(a!.starts[0]!)
  })

  it('plays wrong as one lower note', () => {
    playSound('correct')
    const lowestCorrect = Math.min(...last().oscillators.map((o) => o.frequency.value))
    playSound('wrong')
    const wrong = last().oscillators.slice(2)
    expect(wrong).toHaveLength(1)
    expect(wrong[0]!.frequency.value).toBeLessThan(lowestCorrect)
  })

  it('keeps right and wrong short', () => {
    playSound('correct')
    expect(span(last())).toBeLessThanOrEqual(0.4)
  })

  it('plays finish lasting about a second', () => {
    playSound('finish')
    const s = span(last())
    expect(s).toBeGreaterThanOrEqual(0.8)
    expect(s).toBeLessThanOrEqual(1.3)
  })

  it('reuses one AudioContext across calls', () => {
    playSound('correct')
    playSound('wrong')
    playSound('finish')
    expect(contexts).toHaveLength(1)
  })

  it('resumes a suspended context', () => {
    playSound('correct')
    last().state = 'suspended'
    playSound('wrong')
    expect(last().resume).toHaveBeenCalled()
  })

  it('does nothing without AudioContext', () => {
    vi.stubGlobal('AudioContext', undefined)
    expect(() => playSound('correct')).not.toThrow()
  })

  it('swallows errors from the context', () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('blocked')
        }
      },
    )
    expect(() => playSound('correct')).not.toThrow()

    resetSoundsForTests()
    vi.stubGlobal('AudioContext', FakeContext)
    playSound('correct')
    last().state = 'suspended'
    // A rejected resume must be handled: the returned promise gets a catch
    const handled = vi.fn()
    last().resume.mockReturnValueOnce({ catch: handled } as unknown as Promise<void>)
    expect(() => playSound('wrong')).not.toThrow()
    expect(handled).toHaveBeenCalled()
  })
})
