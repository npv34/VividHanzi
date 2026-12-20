import { useEffect, useRef, useState } from 'react'
import { startRecording, type Recording } from './recorder.ts'
import { stopSpeaking } from './speech.ts'

/** Longest recording: a lesson sentence takes a few seconds. */
/** The longest a recording runs: the ring around the microphone fills in this time. */
export const MAX_RECORD_MS = 15_000

export type RecordPhase = 'idle' | 'starting' | 'recording'

/**
 * Record / stop with the microphone released on leaving. `beforeRecord` stops anything
 * that must not end up in the recording (the model voice is always stopped).
 */
export function useVoiceRecording(beforeRecord?: () => void) {
  const [phase, setPhase] = useState<RecordPhase>('idle')
  const [micBlocked, setMicBlocked] = useState(false)
  const [blob, setBlob] = useState<Blob>()
  const recording = useRef<Recording>(undefined)
  const left = useRef(false)

  useEffect(
    () => () => {
      left.current = true
      void recording.current?.stop()
    },
    [],
  )

  const record = async () => {
    stopSpeaking()
    beforeRecord?.()
    setMicBlocked(false)
    setPhase('starting')
    try {
      const started = await startRecording(MAX_RECORD_MS)
      // The learner left while the microphone was opening: close it right away
      if (left.current) return void started.stop()
      recording.current = started
      setPhase('recording')
      // Stopped by itself at the longest recording (when Stop was tapped, stop() below has done this already)
      void started.ended.then((recorded) => {
        if (left.current || recording.current !== started) return
        recording.current = undefined
        setPhase('idle')
        setBlob(recorded)
      })
    } catch {
      if (left.current) return
      setMicBlocked(true)
      setPhase('idle')
    }
  }
  const stop = async () => {
    const recorded = await recording.current?.stop()
    recording.current = undefined
    if (left.current) return
    setPhase('idle')
    setBlob(recorded)
  }
  return { phase, micBlocked, blob, record, stop, left }
}
