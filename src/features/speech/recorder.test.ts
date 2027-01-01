import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listenToStream } from './micSamples.ts'
import { STOP_TAIL_MS, startRecording } from './recorder.ts'

const stopListening = vi.hoisted(() => vi.fn())
vi.mock('./micSamples.ts', () => ({ listenToStream: vi.fn(() => stopListening) }))

/** A MediaRecorder whose start and stop events the test fires. */
class FakeRecorder {
  static last: FakeRecorder
  state: 'inactive' | 'recording' = 'inactive'
  mimeType = 'audio/webm'
  onstart: (() => void) | null = null
  onstop: (() => void) | null = null
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  stopCalls = 0
  constructor() {
    FakeRecorder.last = this
  }
  start() {
    this.state = 'recording'
  }
  stop() {
    this.stopCalls++
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['a']) })
    this.onstop?.()
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('MediaRecorder', FakeRecorder)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('startRecording', () => {
  it('resolves only once the recorder has really started, so the first word is not lost', async () => {
    let started = false
    void startRecording(15_000).then(() => (started = true))
    await vi.advanceTimersByTimeAsync(0)
    expect(started).toBe(false)
    FakeRecorder.last.onstart?.()
    await vi.advanceTimersByTimeAsync(0)
    expect(started).toBe(true)
  })

  it('keeps recording a moment after Stop, so the last syllable is not cut', async () => {
    const pending = startRecording(15_000)
    await vi.advanceTimersByTimeAsync(0)
    FakeRecorder.last.onstart?.()
    const recording = await pending
    const blob = recording.stop()
    expect(FakeRecorder.last.stopCalls).toBe(0)
    await vi.advanceTimersByTimeAsync(STOP_TAIL_MS)
    expect(FakeRecorder.last.stopCalls).toBe(1)
    expect((await blob).size).toBe(1)
  })

  it('gives the sound as it comes, until the recording ends', async () => {
    const onSamples = vi.fn()
    const pending = startRecording(15_000, onSamples)
    await vi.advanceTimersByTimeAsync(0)
    FakeRecorder.last.onstart?.()
    await pending
    expect(listenToStream).toHaveBeenCalledWith(expect.anything(), onSamples)
    expect(stopListening).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(15_000)
    expect(stopListening).toHaveBeenCalledOnce()
  })

  it('records without the live sound when Web Audio fails', async () => {
    vi.mocked(listenToStream).mockImplementationOnce(() => {
      throw new Error('NotSupportedError')
    })
    const pending = startRecording(15_000, vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    FakeRecorder.last.onstart?.()
    await expect(pending).resolves.toBeDefined()
  })

  it('closes the microphone when it cannot record', async () => {
    const stop = vi.fn()
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) } })
    vi.stubGlobal('MediaRecorder', class { constructor() { throw new Error('NotSupportedError') } })
    await expect(startRecording(15_000)).rejects.toThrow()
    expect(stop).toHaveBeenCalledOnce()
  })

  it('says when it stopped by itself at the longest recording', async () => {
    const pending = startRecording(15_000)
    await vi.advanceTimersByTimeAsync(0)
    FakeRecorder.last.onstart?.()
    const recording = await pending
    let ended: Blob | undefined
    void recording.ended.then((b) => (ended = b))
    await vi.advanceTimersByTimeAsync(15_000)
    expect(ended?.size).toBe(1)
  })
})
