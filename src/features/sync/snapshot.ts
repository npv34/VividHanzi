/**
 * Copy of the user's synced data: exactly what is stored in localStorage
 * (parsed JSON), including its version number. The cloud keeps the same
 * format as the browser, and after a download the Providers load and
 * validate it as usual.
 */
import { createMemoryStorage, isRecord, readJson, writeJson, type KeyValueStorage } from '../../lib/storage.ts'
import {
  COURSES_STORAGE_KEY,
  loadCourseProgress,
  mergeCourseProgress,
  saveCourseProgress,
} from '../courses/progress.ts'
import { CUSTOM_SETS_STORAGE_KEY, loadCustomSets, saveCustomSets } from '../customSets/storage.ts'
import { MY_STUDIES_STORAGE_KEY, loadMyStudies, saveMyStudies } from '../myStudies/storage.ts'
import { createEmptyProgress } from '../progress/progress.ts'
import { PROGRESS_STORAGE_KEY, loadProgress, saveProgress } from '../progress/storage.ts'
import { loadSettings, saveSettings, SETTINGS_STORAGE_KEY } from '../settings/settings.ts'
import type { LanguageCode } from '../../languages/index.ts'
import { mergeCustomSets, mergeMyStudies, mergeProgress } from './merge.ts'

/** What gets synced. Device-only data (the install prompt) does not. */
export const SYNCED_KEYS = [
  PROGRESS_STORAGE_KEY,
  MY_STUDIES_STORAGE_KEY,
  CUSTOM_SETS_STORAGE_KEY,
  COURSES_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
] as const

export type SyncedKey = (typeof SYNCED_KEYS)[number]

export type Snapshot = Partial<Record<SyncedKey, unknown>>

export function isSyncedKey(key: string): key is SyncedKey {
  return (SYNCED_KEYS as readonly string[]).includes(key)
}

export function readSnapshot(storage?: KeyValueStorage): Snapshot {
  const snapshot: Snapshot = {}
  for (const key of SYNCED_KEYS) {
    const value = readJson(key, storage)
    if (value !== undefined) snapshot[key] = value
  }
  return snapshot
}

/** Writes what the copy contains and leaves everything else as it was. */
export function writeSnapshot(snapshot: Snapshot, storage?: KeyValueStorage): void {
  for (const key of SYNCED_KEYS) {
    if (key in snapshot) writeJson(key, snapshot[key], storage)
  }
}

/** Removes all synced data from this browser (device-only data such as the install prompt stays). */
export function clearSnapshot(storage?: KeyValueStorage): void {
  for (const key of SYNCED_KEYS) {
    try {
      storage?.removeItem(key)
    } catch {
      // Storage blocked: nothing to remove
    }
  }
}

/** Turns what comes from the cloud into a copy, dropping anything that isn't app data. */
export function parseSnapshot(value: unknown): Snapshot {
  if (!isRecord(value)) return {}
  const snapshot: Snapshot = {}
  for (const key of SYNCED_KEYS) {
    if (key in value) snapshot[key] = value[key]
  }
  return snapshot
}

/**
 * Combines two copies (see merge.ts). Settings are not combined: the current
 * device's settings win, or the cloud's if this device has none. Only the
 * language being studied is looked at on both sides.
 *
 * `joining`: the local data was never part of the account (learnt signed
 * out), so deleting progress on one side says nothing about the other, and
 * everything is kept.
 */
export function mergeSnapshots(local: Snapshot, remote: Snapshot, joining = false): Snapshot {
  const localData = toStorage(local)
  const remoteData = toStorage(remote)
  const merged = createMemoryStorage()

  const remoteProgress = loadProgress(remoteData)
  const localProgress = loadProgress(localData)
  saveProgress(mergeProgress(joining ? { ...localProgress, resetAt: remoteProgress.resetAt } : localProgress, remoteProgress), merged)
  saveMyStudies(mergeMyStudies(loadMyStudies(localData), loadMyStudies(remoteData)), merged)
  saveCustomSets(mergeCustomSets(loadCustomSets(localData), loadCustomSets(remoteData)), merged)
  saveCourseProgress(mergeCourseProgress(loadCourseProgress(localData), loadCourseProgress(remoteData)), merged)
  const settings = loadSettings(SETTINGS_STORAGE_KEY in local ? localData : remoteData)
  // Never lost to a side that has not chosen. Joining, the account's stays until the learner says otherwise (languages/accountLanguage.ts)
  const [ownLanguage, theirLanguage] = [studyLanguageOf(local), studyLanguageOf(remote)]
  const studyLanguage = joining ? (theirLanguage ?? ownLanguage) : (ownLanguage ?? theirLanguage)
  saveSettings({ ...settings, ...(studyLanguage && { studyLanguage }) }, merged)

  return readSnapshot(merged)
}

/**
 * A copy with the book of mistakes of another one merged in: an app from
 * before the book, on another device or in another tab, saves copies without
 * it. A deletion in `copy` empties the other book too. `added`: `copy` lacked
 * part of the result.
 */
export function withBookOf(other: Snapshot, copy: Snapshot): { snapshot: Snapshot; added: boolean } {
  const snapshot = normalizeSnapshot(copy)
  if (!(PROGRESS_STORAGE_KEY in copy)) return { snapshot, added: false }
  const data = toStorage(snapshot)
  const theirs = loadProgress(toStorage(other))
  const own = loadProgress(data)
  const sameReset = own.resetAt === theirs.resetAt
  const merged = mergeProgress({ ...createEmptyProgress(), mistakes: theirs.mistakes, ...(sameReset && own.resetAt !== undefined && { resetAt: own.resetAt }) }, own)
  saveProgress(merged, data)
  return { snapshot: readSnapshot(data), added: Object.entries(merged.mistakes).some(([key, mistake]) => own.mistakes[key] !== mistake) }
}

/**
 * The copy exactly as the Providers would save it. Needed after a download:
 * the database (jsonb) reorders keys, so otherwise each Provider's first save
 * would look like a change to upload again.
 */
export function normalizeSnapshot(snapshot: Snapshot): Snapshot {
  const data = toStorage(snapshot)
  const normalized = createMemoryStorage()
  if (PROGRESS_STORAGE_KEY in snapshot) saveProgress(loadProgress(data), normalized)
  if (MY_STUDIES_STORAGE_KEY in snapshot) saveMyStudies(loadMyStudies(data), normalized)
  if (CUSTOM_SETS_STORAGE_KEY in snapshot) saveCustomSets(loadCustomSets(data), normalized)
  if (COURSES_STORAGE_KEY in snapshot) saveCourseProgress(loadCourseProgress(data), normalized)
  if (SETTINGS_STORAGE_KEY in snapshot) saveSettings(loadSettings(data), normalized)
  return readSnapshot(normalized)
}

/** The language a copy says is being studied; undefined when nobody chose one. */
export const studyLanguageOf = (copy: Snapshot): LanguageCode | undefined => loadSettings(toStorage(copy)).studyLanguage

function toStorage(snapshot: Snapshot): KeyValueStorage {
  const storage = createMemoryStorage()
  writeSnapshot(snapshot, storage)
  return storage
}
