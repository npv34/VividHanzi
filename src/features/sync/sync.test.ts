import { describe, expect, it } from 'vitest'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { createEmptyProgress, recordAnswer, resetProgress } from '../progress/progress.ts'
import { recordQuestionAnswer } from '../progress/mistakes.ts'
import { loadProgress, PROGRESS_STORAGE_KEY, saveProgress } from '../progress/storage.ts'
import type { ProgressData } from '../progress/types.ts'
import { loadAccountLanguageNotice } from '../../languages/accountLanguage.ts'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../settings/settings.ts'
import { readSnapshot, type Snapshot } from './snapshot.ts'
import { syncUserData, type CloudCopy, type CloudStore } from './sync.ts'
import { loadSyncState, markSyncDirty, saveSyncState } from './syncState.ts'

/** In-memory cloud: every save gets a new `updatedAt`. */
function fakeCloud(initial: CloudCopy | null = null): CloudStore & { copy: CloudCopy | null; saves: number } {
  const cloud = {
    copy: initial,
    saves: 0,
    load: () => Promise.resolve(cloud.copy),
    save: (_userId: string, data: Snapshot) => {
      cloud.saves += 1
      cloud.copy = { data, updatedAt: `T${cloud.saves + 100}` }
      return Promise.resolve(cloud.copy.updatedAt)
    },
  }
  return cloud
}

const monday = new Date(2026, 8, 28, 10, 0)
const tuesday = new Date(2026, 8, 29, 10, 0)

function storageWithAnswer(itemId: 'char:你' | 'char:好', date: Date) {
  const storage = memoryStorage()
  saveProgress(recordAnswer(createEmptyProgress(), itemId, true, date), storage)
  return storage
}

const noChanges = () => 0

describe('syncUserData', () => {
  it('the first time, uploads local data to an empty cloud', async () => {
    const storage = storageWithAnswer('char:你', monday)
    const cloud = fakeCloud()

    const localChanged = await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })

    expect(localChanged).toBe(false)
    expect(cloud.copy?.data).toEqual(readSnapshot(storage))
    expect(loadSyncState(storage)).toEqual({ userId: 'user-1', syncedAt: 'T101', dirty: false })
  })

  it.each([
    // [this device, the account] → [language used, what the learner is told]
    ['ko', 'zh', 'zh', { account: 'zh', device: 'ko' }],
    [undefined, 'ko', 'ko', { account: 'ko' }],
    ['ko', undefined, 'ko', null],
    ['ko', 'ko', 'ko', null],
  ] as const)('signing in with %s here and %s in the account', async (here, there, used, notice) => {
    const withLanguage = (studyLanguage?: 'zh' | 'ko') => {
      const storage = memoryStorage()
      saveSettings({ ...DEFAULT_SETTINGS, ...(studyLanguage && { studyLanguage }) }, storage)
      return storage
    }
    const cloud = fakeCloud({ data: readSnapshot(withLanguage(there)), updatedAt: 'T1' })
    const storage = withLanguage(here)
    await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })
    expect(loadSettings(storage).studyLanguage).toBe(used)
    expect(cloud.copy?.data).toEqual(readSnapshot(storage))
    expect(loadAccountLanguageNotice(storage)).toEqual(notice)
  })

  it('on a new device, merges local data with the cloud', async () => {
    const other = storageWithAnswer('char:好', monday)
    const cloud = fakeCloud({ data: readSnapshot(other), updatedAt: 'T1' })
    const storage = storageWithAnswer('char:你', tuesday)

    const localChanged = await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })

    expect(localChanged).toBe(true)
    expect(Object.keys(loadProgress(storage).items).toSorted()).toEqual(['char:你', 'char:好'])
    expect(cloud.copy?.data).toEqual(readSnapshot(storage))
  })

  it("signing in on a device holding another account's data replaces it with this account's", async () => {
    const mine = storageWithAnswer('char:好', monday)
    const cloud = fakeCloud({ data: readSnapshot(mine), updatedAt: 'T1' })
    const storage = storageWithAnswer('char:你', tuesday)
    saveSyncState({ userId: 'user-A', syncedAt: 'T9', dirty: false }, storage)

    const localChanged = await syncUserData({ cloud, userId: 'user-B', storage, changeCount: noChanges })

    expect(localChanged).toBe(true)
    expect(Object.keys(loadProgress(storage).items)).toEqual(['char:好'])
    expect(cloud.saves).toBe(0)
    expect(loadSyncState(storage)).toEqual({ userId: 'user-B', syncedAt: 'T1', dirty: false })
  })

  it("leaves nothing of the other account behind, even data the new account's copy doesn't have", async () => {
    const cloud = fakeCloud({ data: { [PROGRESS_STORAGE_KEY]: readSnapshot(storageWithAnswer('char:好', monday))[PROGRESS_STORAGE_KEY] }, updatedAt: 'T1' })
    const storage = storageWithAnswer('char:你', tuesday)
    storage.setItem('hanzivocab.courses', JSON.stringify({ version: 1, courses: { a: { lessons: {} } } }))
    saveSyncState({ userId: 'user-A', syncedAt: 'T9', dirty: false }, storage)

    await syncUserData({ cloud, userId: 'user-B', storage, changeCount: noChanges })

    expect(storage.getItem('hanzivocab.courses')).toBeNull()
  })

  it('a new account on a device holding another account\'s data starts empty, and nothing is uploaded to it yet', async () => {
    const storage = storageWithAnswer('char:你', tuesday)
    saveSyncState({ userId: 'user-A', syncedAt: 'T9', dirty: false }, storage)
    const cloud = fakeCloud()

    const localChanged = await syncUserData({ cloud, userId: 'user-B', storage, changeCount: noChanges })

    expect(localChanged).toBe(true)
    expect(readSnapshot(storage)).toEqual({})
    expect(cloud.saves).toBe(0)
    expect(loadSyncState(storage)?.userId).toBe('user-B')
    // The next sync uploads what B has by then (after the app reloaded B's empty data)
    await syncUserData({ cloud, userId: 'user-B', storage, changeCount: noChanges })
    expect(cloud.saves).toBe(1)
  })

  it("keeps another account's unsynced changes aside, and gives them back when that account signs in here again", async () => {
    const storage = storageWithAnswer('char:你', tuesday)
    saveSyncState({ userId: 'user-A', syncedAt: 'T9', dirty: true }, storage)
    const cloudB = fakeCloud({ data: readSnapshot(storageWithAnswer('char:好', monday)), updatedAt: 'T1' })

    await syncUserData({ cloud: cloudB, userId: 'user-B', storage, changeCount: noChanges })
    expect(Object.keys(loadProgress(storage).items)).toEqual(['char:好'])
    expect(JSON.stringify(cloudB.copy?.data)).not.toContain('char:你')

    const cloudA = fakeCloud({ data: {}, updatedAt: 'T9' })
    await syncUserData({ cloud: cloudA, userId: 'user-A', storage, changeCount: noChanges })
    expect(Object.keys(loadProgress(storage).items)).toEqual(['char:你'])
    expect(storage.getItem('hanzivocab.pending.user-A')).toBeNull()
    expect(cloudA.saves).toBe(0) // switching never waits on the network
    expect(loadSyncState(storage)).toMatchObject({ userId: 'user-A', dirty: true })
    await syncUserData({ cloud: cloudA, userId: 'user-A', storage, changeCount: noChanges })
    expect(JSON.stringify(cloudA.copy?.data)).toContain('char:你')
  })

  it('keeps set-aside changes until they are uploaded: a failed upload loses nothing', async () => {
    const storage = memoryStorage()
    storage.setItem('hanzivocab.pending.user-A', JSON.stringify(readSnapshot(storageWithAnswer('char:你', tuesday))))
    const failing: CloudStore = { load: () => Promise.resolve({ data: {}, updatedAt: 'T9' }), save: () => Promise.reject(new Error('offline')) }

    await expect(syncUserData({ cloud: failing, userId: 'user-A', storage, changeCount: noChanges })).rejects.toThrow()
    expect(storage.getItem('hanzivocab.pending.user-A')).toContain('char:你')

    const cloud = fakeCloud({ data: {}, updatedAt: 'T9' })
    await syncUserData({ cloud, userId: 'user-A', storage, changeCount: noChanges })
    expect(JSON.stringify(cloud.copy?.data)).toContain('char:你')
    expect(storage.getItem('hanzivocab.pending.user-A')).toBeNull()
  })

  it('switching accounts never waits on the network, so a failed upload cannot leave one account\'s data under another', async () => {
    const storage = storageWithAnswer('char:好', monday)
    saveSyncState({ userId: 'user-B', syncedAt: 'T1', dirty: true }, storage)
    storage.setItem('hanzivocab.pending.user-A', JSON.stringify(readSnapshot(storageWithAnswer('char:你', tuesday))))
    const failing: CloudStore = { load: () => Promise.resolve({ data: {}, updatedAt: 'T9' }), save: () => Promise.reject(new Error('offline')) }

    await syncUserData({ cloud: failing, userId: 'user-A', storage, changeCount: noChanges })

    expect(loadSyncState(storage)).toMatchObject({ userId: 'user-A', dirty: true })
    expect(Object.keys(loadProgress(storage).items)).toEqual(['char:你'])
    expect(storage.getItem('hanzivocab.pending.user-B')).toContain('char:好')
    expect(storage.getItem('hanzivocab.pending.user-B')).not.toContain('char:你')
  })

  it("downloads another device's changes without uploading", async () => {
    const storage = storageWithAnswer('char:你', monday)
    const cloud = fakeCloud()
    await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })

    // Another device uploads its progress
    const other = storageWithAnswer('char:好', tuesday)
    cloud.copy = { data: readSnapshot(other), updatedAt: 'T2' }

    const localChanged = await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })

    expect(localChanged).toBe(true)
    expect(Object.keys(loadProgress(storage).items)).toEqual(['char:好'])
    expect(cloud.saves).toBe(1)
    expect(loadSyncState(storage)?.syncedAt).toBe('T2')
  })

  describe('the book of mistakes on a download', () => {
    const key = '["listen-choice","word:好"]'
    const withMistake = (progress: ProgressData, date: Date, id = key) => ({ ...progress, mistakes: recordQuestionAnswer(progress.mistakes, id, false, date) })
    async function pull(mine: ProgressData, theirs: object) {
      const storage = memoryStorage()
      saveProgress(mine, storage)
      saveSyncState({ userId: 'user-1', syncedAt: 'T1', dirty: false }, storage)
      const cloud = fakeCloud({ data: { [PROGRESS_STORAGE_KEY]: { version: 1, ...theirs } }, updatedAt: 'T2' })
      await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })
      return { storage, cloud, progress: loadProgress(storage) }
    }
    const { mistakes: _, ...oldApp } = recordAnswer(createEmptyProgress(), 'char:好', true, tuesday)

    it('stays when an app from before it saved the copy, and goes back up', async () => {
      const { storage, cloud, progress } = await pull(withMistake(createEmptyProgress(), monday), oldApp)
      expect(progress.mistakes[key]).toMatchObject({ wrong: 1 })
      expect(Object.keys(progress.items)).toEqual(['char:好'])
      await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })
      expect(cloud.copy?.data[PROGRESS_STORAGE_KEY]).toMatchObject({ mistakes: { [key]: { wrong: 1 } } })
      expect(loadSyncState(storage)?.dirty).toBe(false)
    })

    it('keeps what is newer here, and has nothing to upload when the copy has it all', async () => {
      const other = withMistake(createEmptyProgress(), monday, '["listen-choice","word:你"]')
      const both = await pull(withMistake(createEmptyProgress(), tuesday), withMistake(other, monday))
      expect(both.progress.mistakes[key]?.changedAt).toBe(tuesday.toISOString())
      expect(Object.keys(both.progress.mistakes)).toHaveLength(2)
      const same = withMistake(createEmptyProgress(), monday)
      expect(loadSyncState((await pull(same, withMistake(same, tuesday))).storage)?.dirty).toBe(false)
    })

    async function push(mine: object, theirs: ProgressData) {
      const storage = memoryStorage({ [PROGRESS_STORAGE_KEY]: JSON.stringify({ version: 1, ...mine }) })
      saveSyncState({ userId: 'user-1', syncedAt: 'T1', dirty: true }, storage)
      const data = memoryStorage()
      saveProgress(theirs, data)
      const cloud = fakeCloud({ data: readSnapshot(data), updatedAt: 'T1' })
      const localChanged = await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })
      return { localChanged, local: loadProgress(storage), uploaded: cloud.copy?.data[PROGRESS_STORAGE_KEY] as ProgressData }
    }

    it('an upload of what an old tab saved here keeps the cloud book and stores it here, without reloading the app', async () => {
      const { localChanged, local, uploaded } = await push(oldApp, withMistake(createEmptyProgress(), monday))
      expect(uploaded.mistakes[key]).toMatchObject({ wrong: 1 })
      expect(Object.keys(uploaded.items)).toEqual(['char:好'])
      expect(local.mistakes).toEqual(uploaded.mistakes)
      expect(localChanged).toBe(false)
    })

    it('an upload after a deletion here empties the cloud book', async () => {
      const { localChanged, uploaded } = await push(resetProgress(tuesday), withMistake(createEmptyProgress(), monday))
      expect(uploaded.mistakes).toEqual({})
      expect(localChanged).toBe(false)
    })

    it('is gone when the progress was deleted on the other device', async () => {
      const { storage, progress } = await pull(withMistake(createEmptyProgress(), monday), resetProgress(tuesday))
      expect(progress.mistakes).toEqual({})
      expect(loadSyncState(storage)?.dirty).toBe(false)
    })
  })

  it('uploads pending local changes', async () => {
    const storage = storageWithAnswer('char:你', monday)
    const cloud = fakeCloud()
    await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })

    saveProgress(recordAnswer(loadProgress(storage), 'char:好', true, tuesday), storage)
    markSyncDirty(storage)
    await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })

    expect(cloud.saves).toBe(2)
    expect(cloud.copy?.data[PROGRESS_STORAGE_KEY]).toEqual(readSnapshot(storage)[PROGRESS_STORAGE_KEY])
    expect(loadSyncState(storage)?.dirty).toBe(false)
  })

  it("an answer given during the upload does not overwrite another device's changes", async () => {
    const storage = storageWithAnswer('char:你', monday)
    saveSyncState({ userId: 'user-1', syncedAt: 'T1', dirty: true }, storage)
    const cloud = fakeCloud({ data: readSnapshot(storageWithAnswer('char:好', monday)), updatedAt: 'T2' })
    const inMemory = loadProgress(storage)
    let changes = 0
    const save = cloud.save
    cloud.save = (userId, data) => {
      saveProgress(recordAnswer(inMemory, 'word:谢谢', true, tuesday), storage)
      changes += 1
      return save(userId, data)
    }
    await syncUserData({ cloud, userId: 'user-1', storage, changeCount: () => changes })
    expect(Object.keys(loadProgress(storage).items).toSorted()).toEqual(['char:你', 'char:好', 'word:谢谢'])
  })

  // Each tab counts only its own changes
  it.each([
    ['a merge', 'T2'],
    ['a plain upload', 'T1'],
  ])('an answer in another tab during %s is kept, and still to upload', async (_, updatedAt) => {
    const storage = storageWithAnswer('char:你', monday)
    saveSyncState({ userId: 'user-1', syncedAt: 'T1', dirty: true }, storage)
    const cloud = fakeCloud({ data: readSnapshot(storageWithAnswer('char:好', monday)), updatedAt })
    const save = cloud.save
    cloud.save = (userId, data) => {
      saveProgress(recordAnswer(loadProgress(storage), 'word:谢谢', true, tuesday), storage)
      return save(userId, data)
    }
    await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })
    expect(loadProgress(storage).items).toHaveProperty('word:谢谢')
    expect(loadSyncState(storage)?.dirty).toBe(true)
  })

  it('changes made during an upload stay pending for next time', async () => {
    const storage = storageWithAnswer('char:你', monday)
    let changes = 0
    const cloud = fakeCloud()
    const save = cloud.save
    cloud.save = (userId, data) => {
      changes += 1
      return save(userId, data)
    }

    await syncUserData({ cloud, userId: 'user-1', storage, changeCount: () => changes })

    expect(loadSyncState(storage)?.dirty).toBe(true)
  })

  describe('after deleting the progress', () => {
    const wednesday = new Date(2026, 8, 30, 10, 0)
    const items = (storage: ReturnType<typeof memoryStorage>) => Object.keys(loadProgress(storage).items).toSorted()
    const withReset = (date: Date) => {
      const storage = memoryStorage()
      saveProgress(resetProgress(date), storage)
      return storage
    }

    it('it stays deleted on every device, even if another one had studied meanwhile', async () => {
      const cloud = fakeCloud({ data: readSnapshot(storageWithAnswer('char:好', monday)), updatedAt: 'T2' })
      const phone = withReset(tuesday)
      saveSyncState({ userId: 'user-1', syncedAt: 'T1', dirty: true }, phone) // another device uploaded T2
      await syncUserData({ cloud, userId: 'user-1', storage: phone, changeCount: noChanges })
      expect(items(phone)).toEqual([])

      // A computer with older work not uploaded yet
      const computer = storageWithAnswer('char:你', monday)
      saveSyncState({ userId: 'user-1', syncedAt: 'T2', dirty: true }, computer)
      await syncUserData({ cloud, userId: 'user-1', storage: computer, changeCount: noChanges })
      expect(items(computer)).toEqual([])

      // And one that studied after the deletion keeps that
      const tablet = storageWithAnswer('char:你', wednesday)
      saveSyncState({ userId: 'user-1', syncedAt: 'T2', dirty: true }, tablet)
      await syncUserData({ cloud, userId: 'user-1', storage: tablet, changeCount: noChanges })
      expect(items(tablet)).toEqual(['char:你'])
    })

    it('deleting while signed out does not delete the account when signing in', async () => {
      const cloud = fakeCloud({ data: readSnapshot(storageWithAnswer('char:好', monday)), updatedAt: 'T1' })
      const storage = withReset(tuesday)
      await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })
      expect(items(storage)).toEqual(['char:好'])
      expect(loadProgress(storage).resetAt).toBeUndefined()
    })

    it("deleting while signed out does not delete the account's changes set aside in this browser", async () => {
      const cloud = fakeCloud({ data: {}, updatedAt: 'T1' })
      const storage = withReset(tuesday)
      storage.setItem('hanzivocab.pending.user-1', JSON.stringify(readSnapshot(storageWithAnswer('char:好', monday))))
      await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })
      expect(items(storage)).toEqual(['char:好'])
    })

    // The account signed in here before, left changes set aside, and someone else signed out since
    const setAside = (data: ReturnType<typeof memoryStorage>) => {
      const storage = memoryStorage()
      storage.setItem('hanzivocab.pending.user-1', JSON.stringify(readSnapshot(data)))
      return storage
    }

    it('changes set aside here before the deletion do not bring it back', async () => {
      const cloud = fakeCloud({ data: readSnapshot(withReset(tuesday)), updatedAt: 'T1' })
      const storage = setAside(storageWithAnswer('char:好', monday))
      await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })
      expect(items(storage)).toEqual([])
      expect(JSON.stringify(cloud.copy?.data)).not.toContain('char:好')
    })

    it('a deletion that was itself set aside still applies', async () => {
      const cloud = fakeCloud({ data: readSnapshot(storageWithAnswer('char:好', monday)), updatedAt: 'T1' })
      const storage = setAside(withReset(tuesday))
      await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })
      expect(items(storage)).toEqual([])
    })

    /** A cloud whose upload gives the learner time to answer, over what the app has in memory. */
    const answeringMeanwhile = (data: Snapshot, storage: ReturnType<typeof memoryStorage>) => {
      const cloud = fakeCloud({ data, updatedAt: 'T2' })
      const inMemory = loadProgress(storage)
      let changes = 0
      const save = cloud.save
      cloud.save = (userId, upload) => {
        saveProgress(recordAnswer(inMemory, 'word:谢谢', true, wednesday), storage)
        changes += 1
        return save(userId, upload)
      }
      return { cloud, changeCount: () => changes, restore: () => void (cloud.save = save) }
    }

    it('an answer given during the upload is kept and brings nothing else back', async () => {
      const storage = storageWithAnswer('char:你', monday)
      saveSyncState({ userId: 'user-1', syncedAt: 'T1', dirty: true }, storage)
      const { cloud, changeCount, restore } = answeringMeanwhile(readSnapshot(withReset(tuesday)), storage)
      expect(await syncUserData({ cloud, userId: 'user-1', storage, changeCount })).toBe(true)
      expect(items(storage)).toEqual(['word:谢谢'])
      expect(loadSyncState(storage)?.dirty).toBe(true)
      restore()
      await syncUserData({ cloud, userId: 'user-1', storage, changeCount })
      expect(JSON.stringify(cloud.copy?.data)).not.toContain('char:你')
      expect(JSON.stringify(cloud.copy?.data)).toContain('resetAt')
    })

    it("an answer during the first upload does not let a signed-out deletion reach the account", async () => {
      const storage = withReset(tuesday)
      const { cloud, changeCount } = answeringMeanwhile(readSnapshot(storageWithAnswer('char:好', monday)), storage)
      await syncUserData({ cloud, userId: 'user-1', storage, changeCount })
      expect(items(storage)).toEqual(['char:好', 'word:谢谢'])
    })

    it('what was learnt signed out is kept, even if older than a deletion in the account', async () => {
      const cloud = fakeCloud({ data: readSnapshot(withReset(tuesday)), updatedAt: 'T1' })
      const storage = storageWithAnswer('char:你', monday)
      await syncUserData({ cloud, userId: 'user-1', storage, changeCount: noChanges })
      expect(items(storage)).toEqual(['char:你'])

      // and the next merge does not drop it either
      await syncUserData({ cloud: { ...cloud, load: async () => ({ data: cloud.copy!.data, updatedAt: 'T999' }) }, userId: 'user-1', storage, changeCount: noChanges })
      markSyncDirty(storage)
      await syncUserData({ cloud: { ...cloud, load: async () => ({ data: cloud.copy!.data, updatedAt: 'T1000' }) }, userId: 'user-1', storage, changeCount: noChanges })
      expect(items(storage)).toEqual(['char:你'])
    })
  })
})
