import { describe, expect, it } from 'vitest'
import { createMemoryCache } from '../dictionary/runtime/dictionaryCache.ts'
import { syncPublishedContent, type PublishedIndexEntry } from './contentSync.ts'
import type { PublishedContent } from './types.ts'

const a: PublishedIndexEntry = {
  contentId: 'a',
  kind: 'topic_set',
  slug: 'a',
  version: 1,
}
const b: PublishedIndexEntry = {
  contentId: 'b',
  kind: 'topic_set',
  slug: 'b',
  version: 1,
}

function setup(index: () => Promise<PublishedIndexEntry[]>) {
  const cache = createMemoryCache()
  const loaded: (readonly string[])[] = []
  const deps = {
    loadIndex: index,
    loadKind: async (which: 'courses' | 'rest') => {
      const ids = (await index()).filter((entry) => (entry.kind === 'course') === (which === 'courses')).map((entry) => entry.contentId)
      loaded.push(ids)
      return new Map<string, unknown>(ids.map((id) => [id, `data-${id}`]))
    },
    loadData: async (ids: readonly string[]) => {
      loaded.push(ids)
      return new Map(ids.map((id) => [id, `data-${id}`] as const))
    },
    cache,
    now: () => 1000,
  }
  return { cache, loaded, deps }
}

describe('syncPublishedContent', () => {
  it('downloads data for new entries and stores the manifest', async () => {
    const { deps, loaded, cache } = setup(async () => [a, b])
    const items = await syncPublishedContent(deps)
    expect(loaded).toEqual([[], ['a', 'b']])
    expect(items.map((i) => [i.contentId, i.data, i.retired])).toEqual([
      ['a', 'data-a', false],
      ['b', 'data-b', false],
    ])
    const entry = await cache.get<PublishedContent[]>('content:manifest')
    expect(entry?.source).toBe('vividhanzi-content-v1')
    expect(entry?.fetchedAt).toBe(1000)
    expect(entry?.data).toEqual(items)
  })

  it('a first visit gets the courses ahead of the rest, and keeps them when the rest fails', async () => {
    const course = { ...a, contentId: 'c', kind: 'course' as const, slug: 'c' }
    const { deps } = setup(async () => [a, course])
    const seen: string[][] = []
    const onCourses = (items: PublishedContent[]) => seen.push(items.map((item) => item.contentId))
    const inOrder = await syncPublishedContent({ ...deps, cache: createMemoryCache(), onCourses })
    expect(seen).toEqual([['c']])
    expect(inOrder.map((item) => item.contentId)).toEqual(['a', 'c'])

    const loadKind = deps.loadKind
    deps.loadKind = async (which) => (which === 'rest' ? Promise.reject(new Error('slow')) : loadKind(which))
    expect((await syncPublishedContent(deps)).map((item) => item.contentId)).toEqual(['c'])
    // The next visit asks only for what is missing
    expect((await syncPublishedContent(deps)).map((item) => item.data)).toEqual(['data-a', 'data-c'])
  })

  it('a first visit hears of the index before the courses arrive', async () => {
    const course = { ...a, contentId: 'c', kind: 'course' as const, slug: 'c', language: 'ko' }
    const { deps } = setup(async () => [a, course])
    const events: string[] = []
    let release = () => {}
    const loadKind = deps.loadKind
    const slow = async (which: 'courses' | 'rest') => {
      if (which === 'courses') await new Promise<void>((resolve) => (release = resolve))
      return loadKind(which)
    }
    const sync = syncPublishedContent({
      ...deps,
      loadKind: slow,
      onIndex: (index) => events.push(`index ${index.map((entry) => entry.language ?? '-').join(',')}`),
      onCourses: () => events.push('courses'),
    })
    await new Promise((resolve) => setTimeout(resolve))
    expect(events).toEqual(['index -,ko'])
    release()
    await sync
    expect(events).toEqual(['index -,ko', 'courses'])
  })

  it('does not download unchanged entries', async () => {
    const { deps, loaded } = setup(async () => [a, b])
    await syncPublishedContent(deps)
    loaded.length = 0
    const items = await syncPublishedContent(deps)
    expect(loaded.flat()).toEqual([])
    expect(items).toHaveLength(2)
  })

  it('downloads only the entry whose version changed', async () => {
    let index = [a, b]
    const { deps, loaded } = setup(async () => index)
    await syncPublishedContent(deps)
    loaded.length = 0
    index = [a, { ...b, version: 2 }]
    const items = await syncPublishedContent(deps)
    expect(loaded).toEqual([['b']])
    expect(items.find((i) => i.contentId === 'b')?.version).toBe(2)
  })

  it('keeps entries that left the index as retired', async () => {
    let index = [a, b]
    const { deps } = setup(async () => index)
    await syncPublishedContent(deps)
    index = [a]
    const items = await syncPublishedContent(deps)
    expect(items.find((i) => i.contentId === 'b')).toMatchObject({
      retired: true,
      data: 'data-b',
    })
    expect(items.find((i) => i.contentId === 'a')?.retired).toBe(false)
  })

  it('returns the cached manifest when the index fails', async () => {
    let fail = false
    const { deps } = setup(async () => {
      if (fail) throw new Error('offline')
      return [a]
    })
    const first = await syncPublishedContent(deps)
    fail = true
    expect(await syncPublishedContent(deps)).toEqual(first)
  })

  it('returns [] when the index fails and nothing is cached', async () => {
    const { deps } = setup(async () => {
      throw new Error('offline')
    })
    expect(await syncPublishedContent(deps)).toEqual([])
  })

  it('keeps the old copy when data fails, and drops new entries without data', async () => {
    let index = [a]
    let failData = false
    const { deps } = setup(async () => index)
    const loadData = deps.loadData
    deps.loadData = async (ids) => {
      if (failData) throw new Error('boom')
      return loadData(ids)
    }
    await syncPublishedContent(deps)
    failData = true
    index = [{ ...a, version: 2 }, b]
    const items = await syncPublishedContent(deps)
    expect(items.map((i) => [i.contentId, i.version, i.data])).toEqual([['a', 1, 'data-a']])
  })
})
