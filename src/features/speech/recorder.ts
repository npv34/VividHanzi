import { listenToStream } from './micSamples.ts'

/** Recording the learner's voice. Nothing is stored or uploaded here. */

/** The device can record the microphone in this browser. */
export function canRecord(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia !== undefined
}

export interface Recording {
  /** Stops (if still running), releases the microphone and gives the audio. */
  stop: () => Promise<Blob>
  /** The audio once the recording ends, by `stop` or by itself at `maxMs`. */
  ended: Promise<Blob>
}

/** Stop keeps recording this long: the last syllable still rings when the learner taps (a cut edge reads as an omitted word). */
export const STOP_TAIL_MS = 300

/**
 * Starts recording the microphone; resolves once audio is really captured, so the
 * "recording" cue does not come before the microphone (a lost first word makes the
 * scorer call the sentence unclear). Stops by itself after `maxMs`. Rejects when the
 * microphone is blocked or missing. `onSamples` gets the sound as it comes (mono, 16 kHz).
 */
export async function startRecording(maxMs: number, onSamples?: (samples: Float32Array) => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const release = () => stream.getTracks().forEach((track) => track.stop())
  try {
    return await recordStream(stream, maxMs, release, onSamples)
  } catch (error) {
    // Never leave the microphone open without a recording
    release()
    throw error
  }
}

/** The live sound, when the browser can give it: a recording works without. */
function tryListening(stream: MediaStream, onSamples: (samples: Float32Array) => void): () => void {
  try {
    return listenToStream(stream, onSamples)
  } catch {
    return () => {}
  }
}

async function recordStream(stream: MediaStream, maxMs: number, release: () => void, onSamples?: (samples: Float32Array) => void): Promise<Recording> {
  const recorder = new MediaRecorder(stream)
  const stopListening = onSamples && tryListening(stream, onSamples)
  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => chunks.push(event.data)
  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      stopListening?.()
      release()
      resolve(new Blob(chunks, { type: recorder.mimeType }))
    }
  })
  const started = new Promise<void>((resolve) => {
    recorder.onstart = () => resolve()
  })
  recorder.start()
  await started
  const timer = setTimeout(() => recorder.state !== 'inactive' && recorder.stop(), maxMs)
  return {
    ended: done,
    stop: () => {
      clearTimeout(timer)
      setTimeout(() => recorder.state !== 'inactive' && recorder.stop(), STOP_TAIL_MS)
      return done
    },
  }
}
