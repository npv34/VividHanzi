import { readJson, writeJson, type KeyValueStorage } from '../../lib/storage.ts'
import { clearSnapshot, mergeSnapshots, normalizeSnapshot, parseSnapshot, readSnapshot, studyLanguageOf, withBookOf, writeSnapshot, type Snapshot } from './snapshot.ts'
import { saveAccountLanguageNotice } from '../../languages/accountLanguage.ts'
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

  // Another account's data is here: swap it out in one go, without waiting on the network
  // (a failed or slow upload must never leave one account's data recorded as another's).
  // Its unsynced changes are kept aside for it. The upload happens on the next sync, once the
  // app has reloaded this account's data.
  if (state && state.userId !== userId) {
    if (dirty) writeJson(pendingKey(state.userId), readSnapshot(storage), storage)
    clearSnapshot(storage)
    if (remote) writeSnapshot(normalizeSnapshot(remote.data), storage)
    if (hasPending) writeSnapshot(mergeSnapshots(readSnapshot(storage), pending), storage)
    dropPending() // safe now: the state below marks the merged data as still to upload
    saveSyncState({ userId, syncedAt: remote?.updatedAt ?? '', dirty: hasPending }, storage)
    return true
  }

  const action = planSync(state && { ...state, dirty: dirty || hasPending }, remote?.updatedAt ?? null)
  if (action === 'none') return false
  if (action === 'pull' && remote) {
    const { snapshot, added } = withBookOf(readSnapshot(storage), remote.data)
    writeSnapshot(snapshot, storage)
    saveSyncState({ userId, syncedAt: remote.updatedAt, dirty: added || changeCount() !== countAfterLoad }, storage)
    return true
  }

  // Without a state, what is here was learnt signed out: it joins the account. The changes set
  // aside are the account's own, so they meet the cloud's copy first, like any device's
  const joining = state === null
  const cloudCopy = action === 'merge' ? remote?.data : undefined
  const account = hasPending ? (cloudCopy ? mergeSnapshots(pending, cloudCopy) : pending) : cloudCopy
  const local = readSnapshot(storage)
  const mine = account ? mergeSnapshots(local, account, joining) : local
  // A plain upload replaces the cloud's copy: a tab on an older app may have saved `local` without the book
  const book = action === 'push' && remote ? withBookOf(remote.data, mine) : undefined
  const upload = book?.added ? book.snapshot : mine

  // Written here only once uploaded: the app still has the old data in memory, and an answer given
  // meanwhile saves all of it over this
  const syncedAt = await cloud.save(userId, upload)
  // The count is this tab's alone: another tab's changes show only in what is stored
  const moved = changeCount() !== countAfterLoad || JSON.stringify(readSnapshot(storage)) !== JSON.stringify(local)
  if (account !== undefined) writeSnapshot(moved ? mergeSnapshots(readSnapshot(storage), upload, joining) : upload, storage)
  // Not reported as a change: reloading the app after each answer would end the session being played
  else if (upload !== mine) writeSnapshot(moved ? withBookOf(upload, readSnapshot(storage)).snapshot : upload, storage)
  dropPending()
  const accountLanguage = joining && account ? studyLanguageOf(account) : undefined
  const device = studyLanguageOf(local)
  if (accountLanguage && accountLanguage !== device) saveAccountLanguageNotice({ account: accountLanguage, ...(device && { device }) }, storage)
  saveSyncState({ userId, syncedAt, dirty: moved }, storage)
  return account !== undefined
}
