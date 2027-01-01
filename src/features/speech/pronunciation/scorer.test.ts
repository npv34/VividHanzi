import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createScorerClient, wasInstalled, type WorkerLike } from './scorer.ts'
import type { PronunciationTarget } from './target.ts'

const target = {} as PronunciationTarget

function memoryStorage(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init))
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  } as unknown as Storage
}

function fakeWorker() {
  const posted: any[] = []
  const w = {
    posted,
    onmessage: null as ((e: { data: any }) => void) | null,
    onerror: null as (() => void) | null,
    postMessage: (m: any) => void posted.push(m),
    emit(data: any) { w.onmessage?.({ data }) },
  }
  return w satisfies WorkerLike & Record<string, unknown>
}

function setup(init: Record<string, string> = {}, decode = async () => new Float32Array(1)) {
  const worker = fakeWorker()
  const storage = memoryStorage(init)
  let page: (hidden: boolean) => void = () => {}
  const off = vi.fn()
  const client = createScorerClient({
    makeWorker: () => worker,
    storage,
    decode,
    onVisibility: (cb) => ((page = cb), off),
  })
  return { worker, storage, client, off, page: (hidden: boolean) => page(hidden) }
}

async function ready(s: ReturnType<typeof setup>) {
  const p = s.client.load()
  s.worker.emit({ type: 'ready' })
  await p
}

describe('scorer client', () => {
  // jsdom has no Worker, which the client treats as unsupported.
  beforeEach(() => void vi.stubGlobal('Worker', class {}))
  afterEach(() => vi.unstubAllGlobals())
  it('progress from a load that failed does not bring "downloading" back', async () => {
    const s = setup()
    const loading = s.client.load()
    s.worker.emit({ type: 'loadError', reason: 'download' })
    await loading
    s.worker.emit({ type: 'progress', url: 'a', loaded: 1, total: 2 })
    expect(s.client.getState()).toEqual({ status: 'failed', reason: 'download' })
  })

  it('release lets the model go, also in the middle of a load, and it loads again', async () => {
    const s = setup()
    await ready(s)
    s.client.release()
    expect(s.client.getState()).toEqual({ status: 'idle' })
    const loading = s.client.load()
    s.client.release()
    await loading
    expect(s.client.getState()).toEqual({ status: 'idle' })
    await ready(s)
    expect(s.client.getState()).toEqual({ status: 'ready', lang: 'zh' })
  })

  it('starts idle; load() posts load and goes downloading with summed progress, then ready; sets installed and clears loading', async () => {
    const { worker, storage, client } = setup()
    expect(client.getState()).toEqual({ status: 'idle' })
    const listener = vi.fn()
    client.subscribe(listener)
    const p = client.load()
    expect(worker.posted).toEqual([{ type: 'load', lang: 'zh' }])
    expect(storage.getItem('hanzivocab.pronunciation.loading')).toBe('1')
    worker.emit({ type: 'progress', url: 'a', loaded: 10, total: 100 })
    worker.emit({ type: 'progress', url: 'b', loaded: 5, total: 50 })
    worker.emit({ type: 'progress', url: 'a', loaded: 20, total: 100 })
    expect(client.getState()).toEqual({ status: 'downloading', loaded: 25, total: 150 })
    worker.emit({ type: 'ready' })
    await p
    expect(client.getState()).toEqual({ status: 'ready', lang: 'zh' })
    expect(storage.getItem('hanzivocab.pronunciation.loading')).toBeNull()
    expect(wasInstalled(storage)).toBe(true)
    expect(listener).toHaveBeenCalled()
    await client.load()
    expect(worker.posted).toHaveLength(1)
  })

  it('a loadError gives failed/download and clears the loading flag; load() again retries', async () => {
    const { worker, storage, client } = setup()
    const p = client.load()
    worker.emit({ type: 'loadError' })
    await p
    expect(client.getState()).toEqual({ status: 'failed', reason: 'download' })
    expect(storage.getItem('hanzivocab.pronunciation.loading')).toBeNull()
    const p2 = client.load()
    expect(worker.posted.filter((m) => m.type === 'load')).toHaveLength(2)
    worker.emit({ type: 'ready' })
    await p2
    expect(client.getState()).toEqual({ status: 'ready', lang: 'zh' })
  })

  it('a loadError with reason memory gives failed/memory', async () => {
    const { worker, client } = setup()
    const p = client.load()
    worker.emit({ type: 'loadError', reason: 'memory' })
    await p
    expect(client.getState()).toEqual({ status: 'failed', reason: 'memory' })
  })

  it('the loading flag is cleared while the page is hidden during a load, set again when visible, cleared at ready', async () => {
    const { worker, storage, client, page, off } = setup()
    const flag = () => storage.getItem('hanzivocab.pronunciation.loading')
    const p = client.load()
    expect(flag()).toBe('1')
    page(true)
    expect(flag()).toBeNull()
    page(false)
    expect(flag()).toBe('1')
    worker.emit({ type: 'ready' })
    await p
    expect(flag()).toBeNull()
    expect(off).toHaveBeenCalled()
  })

  it('a client created while the loading flag is set starts failed/memory and does not post load until load() is called', () => {
    const { worker, client } = setup({ 'hanzivocab.pronunciation.loading': '1' })
    expect(client.getState()).toEqual({ status: 'failed', reason: 'memory' })
    expect(worker.posted).toEqual([])
    void client.load()
    expect(worker.posted).toEqual([{ type: 'load', lang: 'zh' }])
  })

  it('score() resolves with the matching id\'s result and rejects on scoreError, on decode failure and when not ready', async () => {
    const s = setup()
    await expect(s.client.score(new Blob(), target)).rejects.toThrow()
    await ready(s)
    const p = s.client.score(new Blob(), target)
    await vi.waitFor(() => expect(s.worker.posted).toHaveLength(2))
    const m = s.worker.posted[1]
    expect(m).toMatchObject({ type: 'score', target })
    s.worker.emit({ type: 'result', id: m.id, result: { prob: 1, words: [] } })
    await expect(p).resolves.toEqual({ prob: 1, words: [] })
    const bad = s.client.score(new Blob(), target)
    await vi.waitFor(() => expect(s.worker.posted).toHaveLength(3))
    s.worker.emit({ type: 'scoreError', id: s.worker.posted[2].id })
    await expect(bad).rejects.toThrow()

    const d = setup({}, async () => { throw new Error('decode') })
    await ready(d)
    await expect(d.client.score(new Blob(), target)).rejects.toThrow('decode')
  })

  it('two score() calls resolve independently by id', async () => {
    const s = setup()
    await ready(s)
    const a = s.client.score(new Blob(), target)
    const b = s.client.score(new Blob(), target)
    await vi.waitFor(() => expect(s.worker.posted).toHaveLength(3))
    const [, ma, mb] = s.worker.posted
    expect(ma.id).not.toBe(mb.id)
    s.worker.emit({ type: 'result', id: mb.id, result: { prob: 2, words: [] } })
    s.worker.emit({ type: 'result', id: ma.id, result: { prob: 1, words: [] } })
    expect((await a).prob).toBe(1)
    expect((await b).prob).toBe(2)
  })

  it('a dying worker rejects pending scores and sets failed/memory', async () => {
    const s = setup()
    await ready(s)
    const p = s.client.score(new Blob(), target)
    await vi.waitFor(() => expect(s.worker.posted).toHaveLength(2))
    s.worker.onerror?.()
    await expect(p).rejects.toThrow()
    expect(s.client.getState()).toEqual({ status: 'failed', reason: 'memory' })
  })

  it('starts failed/unsupported without WebAssembly', () => {
    vi.stubGlobal('WebAssembly', undefined)
    expect(setup().client.getState()).toEqual({ status: 'failed', reason: 'unsupported' })
  })

  it('loads the language asked for, and another language in place of the one loaded', async () => {
    const s = setup()
    const ko = s.client.load('ko')
    expect(s.worker.posted).toEqual([{ type: 'load', lang: 'ko' }])
    s.worker.emit({ type: 'ready' })
    await ko
    expect(s.client.getState()).toEqual({ status: 'ready', lang: 'ko' })
    await s.client.load('ko')
    expect(s.worker.posted).toHaveLength(1)
    const zh = s.client.load('zh')
    expect(s.client.getState()).toEqual({ status: 'downloading', loaded: 0, total: 0 })
    expect(s.worker.posted.at(-1)).toEqual({ type: 'load', lang: 'zh' })
    s.worker.emit({ type: 'ready' })
    await zh
    expect(s.client.getState()).toEqual({ status: 'ready', lang: 'zh' })
  })
})
