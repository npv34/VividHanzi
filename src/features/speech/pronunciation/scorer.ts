import type { PronunciationTarget } from './target.ts'

export { MODEL_FILES } from './modelFiles.ts'

export type ScorerState =
  | { status: 'idle' }
  | { status: 'downloading'; loaded: number; total: number }
  | { status: 'ready'; lang: ScorerLanguage }
  | { status: 'failed'; reason: 'download' | 'memory' | 'unsupported' }
/** The languages the scorer is loaded for, one at a time (Pronunciada's language bundles). */
export type ScorerLanguage = 'zh' | 'ko'
export interface ScoredSyllable { text: string; tone_expected: number; tone_heard: number; tone_prob: number; /** When it was said, in seconds. Short: the core of the sound, not all of it. */ start: number; end: number }
/** `score` (0-10) of a word: Korean is judged by words, Chinese by the tones of its syllables. */
export interface ScoreResult { prob: number; words: { text: string; prob: number; start: number; end: number; omitted: boolean; score?: number; syllables: ScoredSyllable[] }[] }
/** A speech model that runs in a worker of this device: this checker, or the recognizer (recognizer.ts). */
export interface ScorerClient<Target = PronunciationTarget, Result = ScoreResult> {
  getState(): ScorerState
  subscribe(listener: () => void): () => void
  /** Loads the scorer for `lang` (Chinese unless said), in place of another language's. */
  load(lang?: ScorerLanguage): Promise<void>
  score(recording: Blob, target: Target): Promise<Result>
  /** The same for sound already decoded: mono, 16 kHz. Checks wait for each other, in the order asked. */
  scoreSamples(samples: Float32Array, target: Target): Promise<Result>
  /** Lets the model go, and the memory it takes; it loads again when asked. */
  release(): void
}
export interface WorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void
  onmessage: ((e: { data: any }) => void) | null
  onerror: ((e?: unknown) => void) | null
  terminate?(): void
}

const LOADING = 'hanzivocab.pronunciation.loading'
const INSTALLED = 'hanzivocab.pronunciation.installed'

export function wasInstalled(storage: Storage, key = INSTALLED): boolean {
  return storage.getItem(key) === '1'
}

export function createScorerClient<Target = PronunciationTarget, Result = ScoreResult>(deps: {
  makeWorker: () => WorkerLike
  storage: Storage
  /** Where "installed" and "loading" are remembered; those of the checker unless said. */
  keys?: { installed: (lang: ScorerLanguage) => string; loading: string }
  /** Called before a load: another model makes room, a phone has no memory for two. */
  makeRoom?: () => void
  decode: (b: Blob) => Promise<Float32Array>
  /** Calls back with true when the page is hidden or going away, false when visible again; returns an unsubscribe. */
  onVisibility?: (cb: (hidden: boolean) => void) => () => void
}): ScorerClient<Target, Result> {
  const { storage, keys = { installed: () => INSTALLED, loading: LOADING } } = deps
  let state: ScorerState =
    typeof WebAssembly === 'undefined' || typeof Worker === 'undefined'
      ? { status: 'failed', reason: 'unsupported' }
      : storage.getItem(keys.loading)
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
  const pending = new Map<number, { resolve: (r: Result) => void; reject: (e: Error) => void }>()
  let nextId = 0
  let loadingLang: ScorerLanguage = 'zh'

  const finishLoad = (s: ScorerState) => {
    storage.removeItem(keys.loading)
    if (s.status === 'ready') storage.setItem(keys.installed(s.lang), '1')
    set(s)
    loading?.off?.()
    loading?.done()
    loading = null
  }

  const onMessage = (m: any) => {
    if (m.type === 'progress') {
      // Still coming from a load that failed
      if (!loading) return
      progress.set(m.url, { loaded: m.loaded, total: m.total })
      let loaded = 0
      let total = 0
      progress.forEach((p) => { loaded += p.loaded; total += p.total })
      set({ status: 'downloading', loaded, total })
    } else if (m.type === 'ready') finishLoad({ status: 'ready', lang: loadingLang })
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

  const client: ScorerClient<Target, Result> = {
    getState: () => state,
    subscribe(l) {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    load(lang = 'zh') {
      // A load of another language waits for the one going on, then loads this one
      if (loading) return loadingLang === lang ? loading.promise : loading.promise.then(() => client.load(lang))
      if ((state.status === 'ready' && state.lang === lang) || (state.status === 'failed' && state.reason === 'unsupported')) return Promise.resolve()
      deps.makeRoom?.()
      loadingLang = lang
      let done!: () => void
      const promise = new Promise<void>((r) => { done = r })
      loading = { promise, done }
      progress.clear()
      storage.setItem(keys.loading, '1')
      // A phone kills a backgrounded tab: that is not a memory crash, so the flag only stands while visible
      loading.off = deps.onVisibility?.((hidden) => (hidden ? storage.removeItem(keys.loading) : storage.setItem(keys.loading, '1')))
      set({ status: 'downloading', loaded: 0, total: 0 })
      worker ??= deps.makeWorker()
      worker.onmessage = (e) => onMessage(e.data)
      worker.onerror = onError
      worker.postMessage({ type: 'load', lang })
      return promise
    },
    release() {
      worker?.terminate?.()
      worker = null
      pending.forEach((p) => p.reject(new Error('released')))
      pending.clear()
      if (loading) finishLoad({ status: 'idle' })
      else if (state.status === 'ready') set({ status: 'idle' })
    },
    async score(recording, target) {
      if (state.status !== 'ready' || !worker) throw new Error('scorer not ready')
      return client.scoreSamples(await deps.decode(recording), target)
    },
    async scoreSamples(samples, target) {
      if (state.status !== 'ready' || !worker) throw new Error('scorer not ready')
      const id = nextId++
      return new Promise<Result>((resolve, reject) => {
        pending.set(id, { resolve, reject })
        worker!.postMessage({ type: 'score', id, samples, target }, [samples.buffer])
      })
    },
  }
  return client
}

/** The models that run on this device: loading one lets the others go. */
const loadable = new Set<{ release(): void }>()
export function createModel<Target, Result>(deps: Omit<Parameters<typeof createScorerClient<Target, Result>>[0], 'makeRoom'>): ScorerClient<Target, Result> {
  const client: ScorerClient<Target, Result> = createScorerClient<Target, Result>({ ...deps, makeRoom: () => loadable.forEach((other) => other !== client && other.release()) })
  loadable.add(client)
  return client
}

/** Tells when the page is hidden or going away, and when it is back. */
export function onVisibility(cb: (hidden: boolean) => void): () => void {
  const change = () => cb(document.visibilityState === 'hidden')
  const hide = () => cb(true)
  document.addEventListener('visibilitychange', change)
  window.addEventListener('pagehide', hide)
  return () => {
    document.removeEventListener('visibilitychange', change)
    window.removeEventListener('pagehide', hide)
  }
}

/** A recording as the checker takes it: mono, 16 kHz. */
export async function decodeRecording(blob: Blob): Promise<Float32Array> {
  const ctx = new AudioContext()
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer())
    const { to16k } = await import('pronunciada')
    return await to16k(audio)
  } finally {
    void ctx.close()
  }
}

export const scorer: ScorerClient = createModel<PronunciationTarget, ScoreResult>({
  makeWorker: () => new Worker(new URL('./scorer.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike,
  storage: localStorage,
  decode: decodeRecording,
  onVisibility,
})
