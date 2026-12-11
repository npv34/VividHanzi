import { afterEach, describe, expect, it, vi } from 'vitest'
import { recognizeOnce } from './recorder.ts'

type Handlers = {
  onresult: ((event: { results: { transcript: string }[][] }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
}

/** A fake SpeechRecognition; `last` is the one recognizeOnce made. */
function installRecognition() {
  const made: (Handlers & { abort: ReturnType<typeof vi.fn> })[] = []
  class FakeRecognition {
    lang = ''
    interimResults = true
    onresult: Handlers['onresult'] = null
    onerror: Handlers['onerror'] = null
    onend: Handlers['onend'] = null
    abort = vi.fn(() => this.onend?.())
    start = vi.fn()
    constructor() {
      made.push(this)
    }
  }
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  return { last: () => made.at(-1)! }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('recognizeOnce', () => {
  it('gives what was heard', async () => {
    const { last } = installRecognition()
    const result = recognizeOnce()
    last().onresult?.({ results: [[{ transcript: '你好' }]] })
    last().onend?.()
    expect(await result).toEqual({ heard: '你好' })
  })

  it('tells a blocked microphone from an unavailable service', async () => {
    const { last } = installRecognition()
    const blocked = recognizeOnce()
    last().onerror?.({ error: 'not-allowed' })
    last().onend?.()
    expect(await blocked).toEqual({ error: 'blocked' })

    const network = recognizeOnce()
    last().onerror?.({ error: 'network' })
    last().onend?.()
    expect(await network).toEqual({ error: 'unavailable' })
  })

  it('treats no speech as hearing nothing', async () => {
    const { last } = installRecognition()
    const result = recognizeOnce()
    last().onerror?.({ error: 'no-speech' })
    last().onend?.()
    expect(await result).toEqual({ heard: '' })
  })

  it('gives up after a while when the browser never ends', async () => {
    vi.useFakeTimers()
    const { last } = installRecognition()
    const result = recognizeOnce()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(last().abort).toHaveBeenCalled()
    expect(await result).toEqual({ heard: '' })
  })

  it('stops when aborted', async () => {
    const { last } = installRecognition()
    const controller = new AbortController()
    const result = recognizeOnce(controller.signal)
    controller.abort()
    expect(last().abort).toHaveBeenCalled()
    expect(await result).toEqual({ heard: '' })
  })
})
