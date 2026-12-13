import type { SupabaseConfig } from '../account/supabase.ts'
import type { KeyValueStorage } from '../../lib/storage.ts'
import type { SoundKind } from './sounds.ts'

const KINDS: SoundKind[] = ['correct', 'wrong', 'finish']
const PATHS_KEY = 'hanzivocab.appSounds'
/** Not 'vividhanzi-…': the service worker deletes those on every update (see isOldAppCache). */
export const SOUNDS_CACHE = 'sounds-1'

export type SoundPaths = Partial<Record<SoundKind, string>>

/** The admin's sound files (app_sounds row): a path per sound that has one. */
export async function fetchSoundPaths(config: SupabaseConfig, fetchFn: typeof fetch): Promise<SoundPaths> {
  const response = await fetchFn(`${config.url}/rest/v1/app_sounds?select=correct,wrong,finish`, {
    headers: { apikey: config.publishableKey, Authorization: `Bearer ${config.publishableKey}` },
  })
  if (!response.ok) throw new Error(`Sound settings request failed (HTTP ${response.status})`)
  const rows: unknown = await response.json()
  const row = (Array.isArray(rows) ? rows[0] : undefined) as Record<string, unknown> | undefined
  const paths: SoundPaths = {}
  for (const kind of KINDS) if (typeof row?.[kind] === 'string') paths[kind] = row[kind]
  return paths
}

export function soundFileUrl(config: SupabaseConfig, path: string): string {
  return `${config.url}/storage/v1/object/public/app-sounds/${encodeURIComponent(path)}`
}

function savedPaths(storage: KeyValueStorage): SoundPaths {
  try {
    const saved: unknown = JSON.parse(storage.getItem(PATHS_KEY) ?? '{}')
    const paths: SoundPaths = {}
    for (const kind of KINDS) {
      const path = (saved as Record<string, unknown> | null)?.[kind]
      if (typeof path === 'string') paths[kind] = path
    }
    return paths
  } catch {
    return {}
  }
}

/**
 * Brings the admin's sound files to this device, in the background: the latest paths (or the
 * saved ones offline), each file from the cache or downloaded and kept, old files dropped.
 * Hands what it got to `apply`; never throws, and a missing file just keeps the built-in sound.
 */
export async function syncSoundFiles(deps: {
  config: SupabaseConfig
  fetchFn: typeof fetch
  storage: KeyValueStorage
  cacheStorage?: CacheStorage
  apply: (files: Partial<Record<SoundKind, ArrayBuffer>>) => void
}): Promise<void> {
  const { config, fetchFn, storage, cacheStorage, apply } = deps
  let paths: SoundPaths
  try {
    paths = await fetchSoundPaths(config, fetchFn)
    storage.setItem(PATHS_KEY, JSON.stringify(paths))
  } catch {
    paths = savedPaths(storage)
  }

  const cache = await cacheStorage?.open(SOUNDS_CACHE).catch(() => undefined)
  const files: Partial<Record<SoundKind, ArrayBuffer>> = {}
  await Promise.all(
    KINDS.map(async (kind) => {
      const path = paths[kind]
      if (!path) return
      const url = soundFileUrl(config, path)
      try {
        const cached = await cache?.match(url)
        if (cached) return void (files[kind] = await cached.arrayBuffer())
        const response = await fetchFn(url)
        if (!response.ok) return
        const bytes = await response.arrayBuffer()
        files[kind] = bytes
        await cache?.put(url, new Response(bytes.slice(0)))
      } catch {
        // This sound stays built-in
      }
    }),
  )

  // Replaced or removed sounds: their old files are of no use any more
  try {
    const wanted = new Set(KINDS.flatMap((kind) => (paths[kind] ? [soundFileUrl(config, paths[kind])] : [])))
    for (const request of (await cache?.keys()) ?? []) if (!wanted.has(request.url)) await cache?.delete(request)
  } catch {
    // Left for the next start
  }
  apply(files)
}
