/** Recording the learner's voice and asking the browser what it heard. Nothing is stored or uploaded here. */

/** The device can record the microphone in this browser. */
export function canRecord(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia !== undefined
}

export interface Recording {
  /** Stops (if still running), releases the microphone and gives the audio. */
  stop: () => Promise<Blob>
}

/** Starts recording the microphone; stops by itself after `maxMs`. Rejects when the microphone is blocked or missing. */
export async function startRecording(maxMs: number): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const recorder = new MediaRecorder(stream)
  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => chunks.push(event.data)
  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop())
      resolve(new Blob(chunks, { type: recorder.mimeType }))
    }
  })
  recorder.start()
  const timer = setTimeout(() => recorder.state !== 'inactive' && recorder.stop(), maxMs)
  return {
    stop: () => {
      clearTimeout(timer)
      if (recorder.state !== 'inactive') recorder.stop()
      return done
    },
  }
}

type RecognitionConstructor = new () => {
  lang: string
  interimResults: boolean
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  abort: () => void
}

function recognitionConstructor(): RecognitionConstructor | undefined {
  const w = globalThis as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

/** The browser can tell what was said (Chrome, Safari): it sends the voice to its own speech service. */
export function canRecognize(): boolean {
  return recognitionConstructor() !== undefined
}

/** Longest wait for an answer: Safari sometimes never ends a recognition. */
const RECOGNITION_TIMEOUT_MS = 10_000

export type RecognitionResult = { heard: string } | { error: 'blocked' | 'unavailable' }

/**
 * Listens once in Mandarin and gives what the browser heard ('' for nothing),
 * or why it couldn't. It says which words it understood, not whether the
 * tones were right: it corrects them. `signal` stops listening.
 */
export function recognizeOnce(signal?: AbortSignal): Promise<RecognitionResult> {
  const Recognition = recognitionConstructor()
  if (!Recognition) return Promise.resolve({ error: 'unavailable' })
  return new Promise((resolve) => {
    const recognition = new Recognition()
    recognition.lang = 'zh-CN'
    recognition.interimResults = false
    let result: RecognitionResult = { heard: '' }
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
      resolve(result)
    }
    const stop = () => {
      recognition.abort()
      finish()
    }
    const timer = setTimeout(stop, RECOGNITION_TIMEOUT_MS)
    signal?.addEventListener('abort', stop)
    recognition.onresult = (event) => {
      result = { heard: event.results[0]?.[0]?.transcript ?? '' }
    }
    recognition.onerror = (event) => {
      // no-speech and aborted just mean nothing was heard
      if (event.error === 'not-allowed' || event.error === 'audio-capture') result = { error: 'blocked' }
      else if (event.error !== 'no-speech' && event.error !== 'aborted') result = { error: 'unavailable' }
    }
    recognition.onend = finish
    try {
      recognition.start()
    } catch {
      result = { error: 'unavailable' }
      finish()
    }
  })
}
