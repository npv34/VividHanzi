import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mic = vi.hoisted(() => ({
  end: (() => {}) as (audio: Blob) => void,
  hear: (() => {}) as (samples: Float32Array) => void,
  stop: vi.fn(),
}))
vi.mock('./recorder.ts', () => ({
  startRecording: async (_: number, onSamples: (samples: Float32Array) => void) => {
    const ended = new Promise<Blob>((resolve) => (mic.end = resolve))
    mic.hear = onSamples
    mic.stop.mockImplementation(() => ended)
    return { stop: mic.stop, ended }
  },
}))
vi.mock('./speech.ts', () => ({ stopSpeaking: () => {} }))
const { useVoiceRecording } = await import('./useVoiceRecording.ts')

const sound = (seconds: number, amplitude: number) => Float32Array.from({ length: seconds * 16_000 }, (_, i) => amplitude * Math.sin((2 * Math.PI * 200 * i) / 16_000))
const voice = sound(1, 0.2)
const silence = (seconds: number) => sound(seconds, 0.0003)

beforeEach(() => {
  mic.stop.mockReset()
})

describe('useVoiceRecording', () => {
  it('goes back to idle with the audio when the recording stops by itself', async () => {
    const { result } = renderHook(() => useVoiceRecording())
    await act(() => result.current.record())
    expect(result.current.phase).toBe('recording')
    const audio = new Blob(['a'])
    await act(async () => mic.end(audio))
    expect(result.current.phase).toBe('idle')
    expect(result.current.blob).toBe(audio)
  })

  it('ends once the learner has finished speaking, and hands on the sound until then', async () => {
    const onSamples = vi.fn()
    const { result } = renderHook(() => useVoiceRecording())
    await act(() => result.current.record({ onSamples }))
    await act(async () => mic.hear(voice))
    expect(result.current.level).toBeGreaterThan(0.5)
    expect(mic.stop).not.toHaveBeenCalled()
    await act(async () => mic.hear(silence(1.3)))
    expect(mic.stop).toHaveBeenCalledOnce()
    expect(result.current.phase).toBe('stopping')
    // What still comes while stopping is not handed on, and does not stop it twice
    await act(async () => mic.hear(silence(1)))
    expect(onSamples).toHaveBeenCalledTimes(2)
    expect(mic.stop).toHaveBeenCalledOnce()
    const audio = new Blob(['a'])
    await act(async () => mic.end(audio))
    expect(result.current.blob).toBe(audio)
    expect(result.current.heardNothing).toBe(false)
  })

  it('waits longer while the sentence is not finished', async () => {
    const { result } = renderHook(() => useVoiceRecording())
    await act(() => result.current.record({ unfinished: () => true }))
    await act(async () => mic.hear(voice))
    await act(async () => mic.hear(silence(1.5)))
    expect(mic.stop).not.toHaveBeenCalled()
    await act(async () => mic.hear(silence(1.1)))
    expect(mic.stop).toHaveBeenCalledOnce()
  })

  it('without any voice says so and keeps no recording; the next one starts clean', async () => {
    const { result } = renderHook(() => useVoiceRecording())
    await act(() => result.current.record())
    await act(async () => mic.hear(silence(6.1)))
    await act(async () => mic.end(new Blob(['a'])))
    expect(result.current.heardNothing).toBe(true)
    expect(result.current.blob).toBeUndefined()
    await act(() => result.current.record())
    expect(result.current.heardNothing).toBe(false)
  })

  it('records under StrictMode too', async () => {
    const { result } = renderHook(() => useVoiceRecording(), { reactStrictMode: true })
    await act(() => result.current.record())
    expect(result.current.phase).toBe('recording')
  })

  it('keeps a recording too quiet to notice when the checker heard something in it', async () => {
    const { result } = renderHook(() => useVoiceRecording())
    await act(() => result.current.record({ heard: () => true }))
    await act(async () => mic.hear(silence(6.1)))
    const audio = new Blob(['a'])
    await act(async () => mic.end(audio))
    expect(result.current.heardNothing).toBe(false)
    expect(result.current.blob).toBe(audio)
  })

  it('leaving while recording closes the microphone', async () => {
    const { result, unmount } = renderHook(() => useVoiceRecording())
    await act(() => result.current.record())
    unmount()
    expect(mic.stop).toHaveBeenCalledOnce()
  })
})
