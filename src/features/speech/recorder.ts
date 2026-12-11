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
}

function recognitionConstructor(): RecognitionConstructor | undefined {
  const w = globalThis as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

/** The browser can tell what was said (Chrome, Safari): it sends the voice to its own speech service. */
export function canRecognize(): boolean {
  return recognitionConstructor() !== undefined
}

/**
 * Listens once in Mandarin and gives what the browser heard, '' for nothing.
 * It says which words it understood, not whether the tones were right: it corrects them.
 */
export function recognizeOnce(): Promise<string> {
  const Recognition = recognitionConstructor()
  if (!Recognition) return Promise.resolve('')
  return new Promise((resolve) => {
    const recognition = new Recognition()
    recognition.lang = 'zh-CN'
    recognition.interimResults = false
    let heard = ''
    recognition.onresult = (event) => {
      heard = event.results[0]?.[0]?.transcript ?? ''
    }
    recognition.onerror = () => {}
    recognition.onend = () => resolve(heard)
    try {
      recognition.start()
    } catch {
      resolve('')
    }
  })
}
