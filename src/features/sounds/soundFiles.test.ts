import { describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { soundFileUrl, syncSoundFiles } from './soundFiles.ts'

const config = { url: 'https://p.supabase.co', publishableKey: 'pk' }
const url = (path: string) => soundFileUrl(config, path)

/** Cache Storage over a Map, enough for one cache. */
function fakeCaches() {
  const entries = new Map<string, ArrayBuffer>()
  const cache = {
    match: async (key: string) => (entries.has(key) ? new Response(entries.get(key)!) : undefined),
    put: async (key: string, response: Response) => void entries.set(key, await response.arrayBuffer()),
    delete: async (key: RequestInfo) => entries.delete(typeof key === 'string' ? key : key.url),
    keys: async () => [...entries.keys()].map((key) => new Request(key)),
  }
  return { entries, storage: { open: async () => cache } as unknown as CacheStorage }
}

function fakeFetch(paths: Record<string, string | null> | 'offline', files: Record<string, number | 'missing'>) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const target = String(input)
    if (paths === 'offline') throw new TypeError('offline')
    if (target.includes('/rest/v1/app_sounds')) return new Response(JSON.stringify([paths]))
    const name = Object.keys(files).find((path) => target === url(path))
    if (!name || files[name] === 'missing') return new Response('', { status: 404 })
    return new Response(new Uint8Array([files[name] as number]))
  }) as unknown as typeof fetch
}

const sizes = (files: Partial<Record<string, ArrayBuffer>>) => Object.fromEntries(Object.entries(files).map(([kind, bytes]) => [kind, new Uint8Array(bytes!)[0]]))

describe('syncSoundFiles', () => {
  it('fetches paths, downloads, caches and applies each file', async () => {
    const caches = fakeCaches()
    const apply = vi.fn()
    await syncSoundFiles({ config, fetchFn: fakeFetch({ correct: 'correct-1.mp3', wrong: 'wrong-1.mp3', finish: null }, { 'correct-1.mp3': 1, 'wrong-1.mp3': 2 }), storage: memoryStorage(), cacheStorage: caches.storage, apply })
    expect(sizes(apply.mock.calls[0]![0])).toEqual({ correct: 1, wrong: 2 })
    expect([...caches.entries.keys()].sort()).toEqual([url('correct-1.mp3'), url('wrong-1.mp3')])
  })

  it('offline: uses the saved paths and the cached files', async () => {
    const caches = fakeCaches()
    const storage = memoryStorage()
    await syncSoundFiles({ config, fetchFn: fakeFetch({ correct: 'correct-1.mp3', wrong: null, finish: null }, { 'correct-1.mp3': 1 }), storage, cacheStorage: caches.storage, apply: () => {} })
    const apply = vi.fn()
    await syncSoundFiles({ config, fetchFn: fakeFetch('offline', {}), storage, cacheStorage: caches.storage, apply })
    expect(sizes(apply.mock.calls[0]![0])).toEqual({ correct: 1 })
  })

  it('a changed path drops the old cached file and applies the new one', async () => {
    const caches = fakeCaches()
    const storage = memoryStorage()
    await syncSoundFiles({ config, fetchFn: fakeFetch({ correct: 'correct-1.mp3', wrong: null, finish: null }, { 'correct-1.mp3': 1 }), storage, cacheStorage: caches.storage, apply: () => {} })
    const apply = vi.fn()
    await syncSoundFiles({ config, fetchFn: fakeFetch({ correct: 'correct-2.mp3', wrong: null, finish: null }, { 'correct-2.mp3': 5 }), storage, cacheStorage: caches.storage, apply })
    expect(sizes(apply.mock.calls[0]![0])).toEqual({ correct: 5 })
    expect([...caches.entries.keys()]).toEqual([url('correct-2.mp3')])
  })

  it('a 404 for one file still applies the others', async () => {
    const apply = vi.fn()
    await syncSoundFiles({ config, fetchFn: fakeFetch({ correct: 'correct-1.mp3', wrong: 'wrong-1.mp3', finish: null }, { 'correct-1.mp3': 'missing', 'wrong-1.mp3': 2 }), storage: memoryStorage(), cacheStorage: fakeCaches().storage, apply })
    expect(sizes(apply.mock.calls[0]![0])).toEqual({ wrong: 2 })
  })

  it('never throws when everything fails, and applies nothing', async () => {
    const apply = vi.fn()
    const broken = { open: async () => Promise.reject(new Error('no caches')) } as unknown as CacheStorage
    await expect(syncSoundFiles({ config, fetchFn: fakeFetch('offline', {}), storage: memoryStorage(), cacheStorage: broken, apply })).resolves.toBeUndefined()
    expect(apply).toHaveBeenCalledWith({})
  })

  it('builds the public URL of a file in the bucket', () => {
    expect(soundFileUrl(config, 'correct-1.mp3')).toBe('https://p.supabase.co/storage/v1/object/public/app-sounds/correct-1.mp3')
  })
})
