import type { PronunciationTarget } from './target.ts'

export { MODEL_FILES } from './modelFiles.ts'

export type ScorerState =
  | { status: 'idle' }
  | { status: 'downloading'; loaded: number; total: number }
  | { status: 'ready' }
  | { status: 'failed'; reason: 'download' | 'memory' | 'unsupported' }
export interface ScoredSyllable { text: string; tone_expected: number; tone_heard: number; tone_prob: number }
export interface ScoreResult { prob: number; words: { text: string; omitted: boolean; syllables: ScoredSyllable[] }[] }
export interface ScorerClient {
  getState(): ScorerState
  subscribe(listener: () => void): () => void
  load(): Promise<void>
  score(recording: Blob, target: PronunciationTarget): Promise<ScoreResult>
}
export interface WorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void
  onmessage: ((e: { data: any }) => void) | null
  onerror: ((e?: unknown) => void) | null
  terminate?(): void
}

const LOADING = 'hanzivocab.pronunciation.loading'
const INSTALLED = 'hanzivocab.pronunciation.installed'

export function wasInstalled(storage: Storage): boolean {
  return storage.getItem(INSTALLED) === '1'
}

export function createScorerClient(deps: {
  makeWorker: () => WorkerLike
  storage: Storage
  decode: (b: Blob) => Promise<Float32Array>
  /** Calls back with true when the page is hidden or going away, false when visible again; returns an unsubscribe. */
  onVisibility?: (cb: (hidden: boolean) => void) => () => void
}): ScorerClient {
  const { storage } = deps
  let state: ScorerState =
    typeof WebAssembly === 'undefined' || typeof Worker === 'undefined'
      ? { status: 'failed', reason: 'unsupported' }
      : storage.getItem(LOADING)
        ? { status: 'failed', reason: 'memory' }
        : { status: 'idle' }
  const listeners = new Set<() => void>()
  const set = (s: ScorerState) => {
    state = s
    listeners.forEach((l) => l())
  }
  let worker: WorkerLike | null = null
  let loading: { promise: Promise<void>; done: () => void; off?: () => void } | null = null
  const progress = new Map<string, { loaded: number; total: number }>()
  const pending = new Map<number, { resolve: (r: ScoreResult) => void; reject: (e: Error) => void }>()
  let nextId = 0

  const finishLoad = (s: ScorerState) => {
    storage.removeItem(LOADING)
    if (s.status === 'ready') storage.setItem(INSTALLED, '1')
    set(s)
    loading?.off?.()
    loading?.done()
    loading = null
  }

  const onMessage = (m: any) => {
    if (m.type === 'progress') {
      progress.set(m.url, { loaded: m.loaded, total: m.total })
      let loaded = 0
      let total = 0
      progress.forEach((p) => { loaded += p.loaded; total += p.total })
      set({ status: 'downloading', loaded, total })
    } else if (m.type === 'ready') finishLoad({ status: 'ready' })
    else if (m.type === 'loadError') finishLoad({ status: 'failed', reason: m.reason === 'memory' ? 'memory' : 'download' })
    else if (m.type === 'result') {
      pending.get(m.id)?.resolve(m.result)
      pending.delete(m.id)
    } else if (m.type === 'scoreError') {
      pending.get(m.id)?.reject(new Error('score failed'))
      pending.delete(m.id)
    }
  }

  const onError = () => {
    worker?.terminate?.()
    worker = null
    pending.forEach((p) => p.reject(new Error('scorer worker died')))
    pending.clear()
    if (loading) finishLoad({ status: 'failed', reason: 'download' })
    else set({ status: 'failed', reason: 'memory' })
  }

  return {
    getState: () => state,
    subscribe(l) {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    load() {
      if (loading) return loading.promise
      if (state.status === 'ready' || state.status === 'failed' && state.reason === 'unsupported') return Promise.resolve()
      let done!: () => void
      const promise = new Promise<void>((r) => { done = r })
      loading = { promise, done }
      progress.clear()
      storage.setItem(LOADING, '1')
      // A phone kills a backgrounded tab: that is not a memory crash, so the flag only stands while visible
      loading.off = deps.onVisibility?.((hidden) => (hidden ? storage.removeItem(LOADING) : storage.setItem(LOADING, '1')))
      set({ status: 'downloading', loaded: 0, total: 0 })
      worker ??= deps.makeWorker()
      worker.onmessage = (e) => onMessage(e.data)
      worker.onerror = onError
      worker.postMessage({ type: 'load' })
      return promise
    },
    async score(recording, target) {
      if (state.status !== 'ready' || !worker) throw new Error('scorer not ready')
      const samples = await deps.decode(recording)
      if (state.status !== 'ready' || !worker) throw new Error('scorer not ready')
      const id = nextId++
      return new Promise<ScoreResult>((resolve, reject) => {
        pending.set(id, { resolve, reject })
        worker!.postMessage({ type: 'score', id, samples, target }, [samples.buffer])
      })
    },
  }
}

async function decode(blob: Blob): Promise<Float32Array> {
  const ctx = new AudioContext()
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer())
    const { to16k } = await import('pronunciada')
    return await to16k(audio)
  } finally {
    void ctx.close()
  }
}

export const scorer: ScorerClient = createScorerClient({
  makeWorker: () => new Worker(new URL('./scorer.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike,
  storage: localStorage,
  decode,
  onVisibility(cb) {
    const change = () => cb(document.visibilityState === 'hidden')
    const hide = () => cb(true)
    document.addEventListener('visibilitychange', change)
    window.addEventListener('pagehide', hide)
    return () => {
      document.removeEventListener('visibilitychange', change)
      window.removeEventListener('pagehide', hide)
    }
  },
})
