/// <reference lib="webworker" />
import { createScorer, type Scorer } from 'pronunciada'
import wasmUrl from 'pronunciada/pronunciada-module.wasm?url'
import { MODEL_FILES } from './modelFiles.ts'

// One language at a time (each needs about 300 MB while scoring): another one replaces it
let loaded: Promise<Scorer> | null = null
let loadedLang: string | null = null

self.onmessage = async (e: MessageEvent) => {
  const m = e.data
  if (m.type === 'load') {
    const lang: string = m.lang ?? 'zh'
    if (loaded && loadedLang !== lang) {
      const old = loaded
      loaded = null
      void old.then((scorer) => scorer.free(), () => {})
    }
    loadedLang = lang
    loaded ??= createScorer({
      lang,
      model: MODEL_FILES + 'model.onnx',
      bundle: MODEL_FILES + `pronunciada-${lang}.bin`,
      onProgress: ({ url, loaded, total }) => self.postMessage({ type: 'progress', url, loaded, total }),
      locateFile: () => wasmUrl,
    })
    try {
      await loaded
      self.postMessage({ type: 'ready' })
    } catch (err) {
      loaded = null
      const memory = err instanceof RangeError || /memory/i.test(err instanceof Error ? err.message : '')
      self.postMessage({ type: 'loadError', reason: memory ? 'memory' : 'download' })
    }
  } else if (m.type === 'score') {
    try {
      const result = (await loaded!).score(m.samples, m.target)
      self.postMessage({ type: 'result', id: m.id, result })
    } catch {
      self.postMessage({ type: 'scoreError', id: m.id })
    }
  }
}
