import { useEffect, useRef, useState } from 'react'
import { startRecording, type Recording } from './recorder.ts'
import { stopSpeaking } from './speech.ts'
import { createVoiceEnd } from './voiceEnd.ts'

/** The longest a recording runs: a lesson sentence takes a few seconds. */
export const MAX_RECORD_MS = 15_000

export type RecordPhase = 'idle' | 'starting' | 'recording' | 'stopping'

export type RecordOptions = {
  /** The sound as it comes: mono, 16 kHz. */
  onSamples?: (samples: Float32Array) => void
  /** True while the sentence is known not to be finished: a pause may then be longer before the recording ends. */
  unfinished?: () => boolean
  /** True when something was heard that is too quiet to notice here: the recording is kept. */
  heard?: () => boolean
}

/**
 * Records until the learner has finished speaking, or stops it, with the microphone released on
 * leaving. `beforeRecord` stops anything that must not end up in the recording (the model voice is
 * always stopped).
 */
export function useVoiceRecording(beforeRecord?: () => void) {
  const [phase, setPhase] = useState<RecordPhase>('idle')
  const [micBlocked, setMicBlocked] = useState(false)
  const [blob, setBlob] = useState<Blob>()
  const [level, setLevel] = useState(0)
  const [heardNothing, setHeardNothing] = useState(false)
  const recording = useRef<Recording>(undefined)
  const left = useRef(false)

  useEffect(() => {
    // StrictMode leaves and comes back at once
    left.current = false
    return () => {
      left.current = true
      void recording.current?.stop()
    }
  }, [])

  const finish = async (keep: boolean) => {
    const current = recording.current
    if (!current) return
    recording.current = undefined
    setPhase('stopping')
    const recorded = await current.stop()
    if (left.current) return
    setPhase('idle')
    if (keep) setBlob(recorded)
    else setHeardNothing(true)
  }

  const record = async ({ onSamples, unfinished, heard }: RecordOptions = {}) => {
    stopSpeaking()
    beforeRecord?.()
    setMicBlocked(false)
    setHeardNothing(false)
    setLevel(0)
    setPhase('starting')
    const end = createVoiceEnd()
    // Sound can come before the recording is ready
    let started: Recording | undefined
    try {
      started = await startRecording(MAX_RECORD_MS, (samples) => {
        if (left.current) return
        end.push(samples)
        setLevel(end.level)
        // Stopping already: the last of the sound still counts for the level, not for the checks
        if (!started || recording.current !== started) return
        onSamples?.(samples)
        const state = end.state(unfinished?.())
        if (state !== 'listening') void finish(state === 'ended' || heard?.() === true)
      })
      // The learner left while the microphone was opening: close it right away
      if (left.current) return void started.stop()
      const current = started
      recording.current = current
      setPhase('recording')
      // Stopped by itself at the longest recording (when it was stopped, finish() has done this already)
      void started.ended.then((recorded) => {
        if (left.current || recording.current !== current) return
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
  const stop = () => finish(true)
  return { phase, micBlocked, blob, level, heardNothing, record, stop, left }
}
