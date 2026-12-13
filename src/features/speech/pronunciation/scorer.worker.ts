/// <reference lib="webworker" />
import { createScorer, type Scorer } from 'pronunciada'
import wasmUrl from 'pronunciada/pronunciada-module.wasm?url'
import { MODEL_FILES } from './modelFiles.ts'

let loaded: Promise<Scorer> | null = null

self.onmessage = async (e: MessageEvent) => {
  const m = e.data
  if (m.type === 'load') {
    loaded ??= createScorer({
      lang: 'zh',
      model: MODEL_FILES + 'model.onnx',
      bundle: MODEL_FILES + 'pronunciada-zh.bin',
      onProgress: ({ url, loaded, total }) => self.postMessage({ type: 'progress', url, loaded, total }),
      locateFile: () => wasmUrl,
    })
    try {
      await loaded
      self.postMessage({ type: 'ready' })
    } catch {
      loaded = null
      self.postMessage({ type: 'loadError' })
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
