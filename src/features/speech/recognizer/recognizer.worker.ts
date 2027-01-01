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

/** A model file, from the browser's storage or downloaded, uncompressed. */
async function modelFile(url: string): Promise<Uint8Array> {
  const cache = await caches.open(CACHE).catch(() => undefined)
  const kept = await cache?.match(url).catch(() => undefined)
  const response = kept ?? (await fetch(url))
  if (!response.ok || !response.body) throw new Error(`${response.status} ${url}`)
  const total = Number(response.headers.get('content-length')) || 0
  let loaded = 0
  const parts: Uint8Array<ArrayBuffer>[] = []
  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    loaded += value.length
    if (!kept) self.postMessage({ type: 'progress', url, loaded, total: Math.max(total, loaded) })
  }
  const file = new Blob(parts)
  // A full storage only means another download next time
  if (!kept) await cache?.put(url, new Response(file, { headers: { 'content-length': String(file.size) } })).catch(() => {})
  return new Uint8Array(await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}

// The same messages as scorer.worker.ts: both are driven by createScorerClient
self.onmessage = async (event: MessageEvent) => {
  const message = event.data
  if (message.type === 'load') {
    const lang = message.lang as keyof typeof LANGUAGE_CODES
    try {
      // One language at a time (about 120 MB each): the one before is let go first
      recognizer = undefined
      const [wasm, model, voice] = await Promise.all([fetch(wasmUrl).then((response) => response.arrayBuffer()), modelFile(modelOf(lang)), modelFile(VOICE_MODEL)])
      recognizer = await createRecognizer(wasm, model, voice, LANGUAGE_CODES[lang])
      self.postMessage({ type: 'ready' })
    } catch (error) {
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
