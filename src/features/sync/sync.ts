import { readJson, writeJson, type KeyValueStorage } from '../../lib/storage.ts'
import { clearSnapshot, mergeSnapshots, normalizeSnapshot, parseSnapshot, readSnapshot, writeSnapshot, type Snapshot } from './snapshot.ts'
import { loadSyncState, planSync, saveSyncState } from './syncState.ts'

/** Where an account's unsynced changes wait when another account takes over this browser (not a synced key: never cleared or uploaded as such). */
const pendingKey = (userId: string) => `hanzivocab.pending.${userId}`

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
  // Changes of this account kept aside when another account took over this browser
  const pending = parseSnapshot(readJson(pendingKey(userId), storage))
  const hasPending = Object.keys(pending).length > 0
  const dropPending = () => hasPending && storage?.removeItem(pendingKey(userId))
  const mergePending = () => hasPending && writeSnapshot(mergeSnapshots(readSnapshot(storage), pending, state === null), storage)

  // Another account's data is here: swap it out in one go, without waiting on the network
  // (a failed or slow upload must never leave one account's data recorded as another's).
  // Its unsynced changes are kept aside for it. The upload happens on the next sync, once the
  // app has reloaded this account's data.
  if (state && state.userId !== userId) {
    if (dirty) writeJson(pendingKey(state.userId), readSnapshot(storage), storage)
    clearSnapshot(storage)
    if (remote) writeSnapshot(normalizeSnapshot(remote.data), storage)
    mergePending()
    dropPending() // safe now: the state below marks the merged data as still to upload
    saveSyncState({ userId, syncedAt: remote?.updatedAt ?? '', dirty: hasPending }, storage)
    return true
  }

  // Same account (or data learnt signed out): its set-aside changes join the local data first;
  // the set-aside copy is kept until the upload succeeds
  mergePending()
  const action = planSync(state && { ...state, dirty: dirty || hasPending }, remote?.updatedAt ?? null)
  if (action === 'none') return false

  const local = readSnapshot(storage)
  let upload: Snapshot | null = null
  let localChanged = hasPending
  if (action === 'pull' && remote) {
    writeSnapshot(normalizeSnapshot(remote.data), storage)
    localChanged = true
  } else if (action === 'merge' && remote) {
    upload = mergeSnapshots(local, remote.data, state === null)
    writeSnapshot(upload, storage)
    localChanged = true
  } else {
    upload = local
  }

  const syncedAt = upload ? await cloud.save(userId, upload) : (remote?.updatedAt ?? '')
  dropPending()
  saveSyncState({ userId, syncedAt, dirty: changeCount() !== countAfterLoad }, storage)
  return localChanged
}
