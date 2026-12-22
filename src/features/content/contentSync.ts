import type { DictionaryCache } from '../dictionary/runtime/dictionaryCache.ts'
import type { PublishedIndexEntry } from './publishedSource.ts'
import type { PublishedContent } from './types.ts'

export type { PublishedIndexEntry }

export const MANIFEST_KEY = 'content:manifest'
const MANIFEST_SOURCE = 'vividhanzi-content-v1'

export interface SyncDeps {
  loadIndex: () => Promise<PublishedIndexEntry[]>
  loadData: (contentIds: readonly string[]) => Promise<Map<string, unknown>>
  /** Without ids: with nothing cached, waiting for the index first only costs a round trip. */
  loadKind: (which: 'courses' | 'rest') => Promise<Map<string, unknown>>
  /** The index of a first visit, ahead of the courses: what languages they teach. */
  onIndex?: (index: PublishedIndexEntry[]) => void
  /** The courses of a first visit, ahead of the rest. */
  onCourses?: (items: PublishedContent[]) => void
  cache: DictionaryCache
  now: () => number
}

export async function readManifest(cache: DictionaryCache): Promise<PublishedContent[]> {
  const entry = await cache.get<PublishedContent[]>(MANIFEST_KEY)
  return Array.isArray(entry?.data) ? entry.data : []
}

/**
 * Brings the cached published content up to date: downloads only new or
 * changed entries, and keeps the ones that were unpublished (as retired).
 * Offline or on error it returns what is cached; it never throws.
 */
export async function syncPublishedContent(deps: SyncDeps): Promise<PublishedContent[]> {
  const cached = await readManifest(deps.cache)
  if (cached.length === 0) return firstSync(deps)
  let index: PublishedIndexEntry[]
  try {
    index = await deps.loadIndex()
  } catch {
    return cached
  }

  const cachedById = new Map(cached.map((item) => [item.contentId, item]))
  const stale = index.filter((entry) => {
    const old = cachedById.get(entry.contentId)
    return !old || old.version !== entry.version
  })
  let downloaded = new Map<string, unknown>()
  try {
    downloaded = await deps.loadData(stale.map((entry) => entry.contentId))
  } catch {
    // Keep the old copies below
  }

  const items: PublishedContent[] = []
  for (const entry of index) {
    const old = cachedById.get(entry.contentId)
    if (downloaded.has(entry.contentId)) {
      items.push({
        ...entry,
        data: downloaded.get(entry.contentId),
        retired: false,
      })
    } else if (old) {
      // Unchanged, or the download failed: keep the cached copy
      items.push({ ...old, retired: false })
    }
  }
  const listed = new Set(index.map((entry) => entry.contentId))
  for (const old of cached) {
    if (!listed.has(old.contentId)) items.push({ ...old, retired: true })
  }

  await save(deps, items)
  return items
}

const save = ({ cache, now }: SyncDeps, items: PublishedContent[]) => cache.set({ key: MANIFEST_KEY, data: items, fetchedAt: now(), source: MANIFEST_SOURCE })

/**
 * Nothing cached: the index, which is enough for the language chooser; the courses, which Home waits for; then the
 * grammar notes, topics and readings.
 */
async function firstSync(deps: SyncDeps): Promise<PublishedContent[]> {
  let index: PublishedIndexEntry[]
  let data: Map<string, unknown>
  try {
    const indexRequest = deps.loadIndex()
    // Its failure is the one below
    indexRequest.then((entries) => deps.onIndex?.(entries), () => {})
    ;[index, data] = await Promise.all([indexRequest, deps.loadKind('courses')])
  } catch {
    return []
  }
  const itemsOf = () => index.flatMap((entry) => (data.has(entry.contentId) ? [{ ...entry, data: data.get(entry.contentId), retired: false }] : []))
  deps.onCourses?.(itemsOf())
  try {
    data = new Map([...data, ...(await deps.loadKind('rest'))])
  } catch {
    // The courses are kept; the next sync downloads what is missing
  }
  const items = itemsOf()
  await save(deps, items)
  return items
}
