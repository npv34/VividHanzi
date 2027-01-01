/// <reference lib="webworker" />
import { LANGUAGE_CODES, modelOf, VOICE_MODEL } from './modelFiles.ts'
import { createRecognizer, type Recognizer } from './tinyasr.ts'
import { trimToVoice } from '../voiceEnd.ts'
import wasmUrl from './tinyasr.wasm?url'

/** Kept in the browser, apart from the app's own caches: a new version of the app does not download it again. */
const CACHE = 'tinyasr-10'

let recognizer: Recognizer | undefined

/** Far below a voice (-55 dB). Trained on real rooms, the model adds words to perfect silence, which noise suppression leaves: 104 of 120 test sentences right without this, 116 with it. */
const withRoomNoise = (samples: Float32Array) => samples.map((sample) => sample + 0.003 * (Math.random() * 2 - 1))

const unzip = async (file: Blob) => new Uint8Array(await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())

/** A model file, from the browser's storage or downloaded, uncompressed. */
async function modelFile(url: string, signal: AbortSignal): Promise<Uint8Array> {
  const cache = await caches.open(CACHE).catch(() => undefined)
  const kept = await cache?.match(url).catch(() => undefined)
  if (kept) {
    try {
      return await unzip(await kept.blob())
    } catch {
      // Damaged: downloaded again
      await cache?.delete(url).catch(() => {})
    }
  }
  const response = await fetch(url, { signal })
  if (!response.ok || !response.body) throw new Error(`${response.status} ${url}`)
  const total = Number(response.headers.get('content-length')) || 0
  let loaded = 0
  const parts: Uint8Array<ArrayBuffer>[] = []
  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    loaded += value.length
    self.postMessage({ type: 'progress', url, loaded, total: Math.max(total, loaded) })
  }
  const file = new Blob(parts)
  const model = await unzip(file)
  // Only once it is known to be whole. A full storage only means another download next time
  await cache?.put(url, new Response(file)).catch(() => {})
  return model
}

// The same messages as scorer.worker.ts: both are driven by createScorerClient
self.onmessage = async (event: MessageEvent) => {
  const message = event.data
  if (message.type === 'load') {
    const lang = message.lang as keyof typeof LANGUAGE_CODES
    const downloads = new AbortController()
    try {
      // One language at a time (about 120 MB each): the one before is let go first
      recognizer = undefined
      const [wasm, model, voice] = await Promise.all([fetch(wasmUrl, { signal: downloads.signal }).then((response) => response.arrayBuffer()), modelFile(modelOf(lang), downloads.signal), modelFile(VOICE_MODEL, downloads.signal)])
      recognizer = await createRecognizer(wasm, model, voice, LANGUAGE_CODES[lang])
      self.postMessage({ type: 'ready' })
    } catch (error) {
      // One missing file is enough: the others need not go on
      downloads.abort()
      const memory = error instanceof RangeError || (error instanceof Error && /memory/i.test(error.message))
      self.postMessage({ type: 'loadError', reason: memory ? 'memory' : 'download' })
    }
  } else if (message.type === 'score') {
    try {
      // In the silence after a sentence it makes words up
      const said = trimToVoice(message.samples)
      self.postMessage({ type: 'result', id: message.id, result: said.length > 0 ? recognizer!.recognize(withRoomNoise(said)) : '' })
    } catch {
      self.postMessage({ type: 'scoreError', id: message.id })
    }
  }
}
