import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

let end: (blob: Blob) => void = () => {}
vi.mock('./recorder.ts', () => ({
  startRecording: async () => {
    const ended = new Promise<Blob>((resolve) => (end = resolve))
    return { stop: () => ended, ended }
  },
}))
vi.mock('./speech.ts', () => ({ stopSpeaking: () => {} }))
const { useVoiceRecording } = await import('./useVoiceRecording.ts')

describe('useVoiceRecording', () => {
  it('goes back to idle with the audio when the recording stops by itself', async () => {
    const { result } = renderHook(() => useVoiceRecording())
    await act(() => result.current.record())
    expect(result.current.phase).toBe('recording')
    const audio = new Blob(['a'])
    await act(async () => end(audio))
    expect(result.current.phase).toBe('idle')
    expect(result.current.blob).toBe(audio)
  })
})
