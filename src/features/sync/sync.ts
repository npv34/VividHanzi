import type { KeyValueStorage } from '../../lib/storage.ts'
import { clearSnapshot, mergeSnapshots, normalizeSnapshot, readSnapshot, writeSnapshot, type Snapshot } from './snapshot.ts'
import { loadSyncState, planSync, saveSyncState } from './syncState.ts'

/** The cloud copy of the user's data. */
export interface CloudCopy {
  data: Snapshot
  updatedAt: string
}

/** Where the copy is stored. In the app it is Supabase; in tests, an in-memory object. */
export interface CloudStore {
  load: (userId: string) => Promise<CloudCopy | null>
  /** Saves the copy and returns its new `updatedAt`. */
  save: (userId: string, data: Snapshot) => Promise<string>
}

type SyncOptions = {
  cloud: CloudStore
  userId: string
  storage?: KeyValueStorage
  /**
   * How many local changes there have been since the app started. If it
   * changes while waiting for the network, the new changes aren't uploaded yet.
   */
  changeCount: () => number
}

/**
 * One full sync (see planSync). Returns `true` if it changed the local data,
 * so the app reloads it.
 */
export async function syncUserData({ cloud, userId, storage, changeCount }: SyncOptions): Promise<boolean> {
  const countAtStart = changeCount()
  const remote = await cloud.load(userId)

  const countAfterLoad = changeCount()
  const state = loadSyncState(storage)
  const dirty = (state?.dirty ?? false) || countAfterLoad !== countAtStart
  const action = planSync(state && { ...state, dirty }, userId, remote?.updatedAt ?? null)
  if (action === 'none') return false

  // Data of another account is never kept: it goes before anything of this account comes in
  if (state && state.userId !== userId) clearSnapshot(storage)
  const local = readSnapshot(storage)
  let upload: Snapshot | null = null
  let localChanged = false
  if (action === 'reset') {
    upload = {}
    localChanged = true
  } else if (action === 'pull' && remote) {
    writeSnapshot(normalizeSnapshot(remote.data), storage)
    localChanged = true
  } else if (action === 'merge' && remote) {
    upload = mergeSnapshots(local, remote.data)
    writeSnapshot(upload, storage)
    localChanged = true
  } else {
    upload = local
  }

  const syncedAt = upload ? await cloud.save(userId, upload) : (remote?.updatedAt ?? '')
  saveSyncState({ userId, syncedAt, dirty: changeCount() !== countAfterLoad }, storage)
  return localChanged
}
