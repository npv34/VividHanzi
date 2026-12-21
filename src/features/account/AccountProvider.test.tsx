import { act, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getUiLocale } from '../../i18n/index.ts'
import { DEFAULT_SETTINGS, loadSettings } from '../settings/settings.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { useAccount, type AccountContextValue } from './accountContext.ts'
import { AccountProvider } from './AccountProvider.tsx'

const authSignOut = vi.hoisted(() => vi.fn(async () => ({ error: null })))
const authListener = vi.hoisted(() => ({ emit: (_event: string, _session: unknown) => {} }))
vi.mock('../sync/sync.ts', () => ({ syncUserData: vi.fn(async () => true) }))
const library = vi.hoisted(() => ({ session: true, loads: 0 }))
vi.mock('./supabase.ts', () => ({
  mayHaveSession: () => library.session,
  isSessionKey: (key: string | null) => key === 'sb-x-auth-token',
  getSupabaseConfig: () => null,
  createSupabaseCloud: () => ({}),
  loadSupabaseClient: async () => (library.loads++, {
    auth: {
      signInWithOAuth: async () => ({ error: null }),
      signOut: authSignOut,
      onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
        authListener.emit = callback
        setTimeout(() => callback('SIGNED_IN', { user: { id: 'u1', email: 'a@b.c' } }), 0)
        return { data: { subscription: { unsubscribe: () => {} } } }
      },
    },
  }),
}))

describe('AccountProvider', () => {
  afterEach(() => vi.unstubAllGlobals())

  async function syncWith(uiLanguage: string) {
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    const storage = memoryStorage({ 'hanzivocab.settings': JSON.stringify({ version: 1, uiLanguage }) })
    const { syncUserData } = await import('../sync/sync.ts')
    vi.mocked(syncUserData).mockClear()
    render(<AccountProvider storage={storage} config={{ url: 'http://x', publishableKey: 'k' }}>{() => null}</AccountProvider>)
    await waitFor(() => expect(syncUserData).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 20))
    return reload
  }

  it('reloads when a synced interface language differs from the active one', async () => {
    expect(getUiLocale()).toBe('en')
    expect(await syncWith('vi')).toHaveBeenCalled()
  })

  it('does not reload when the language is the same', async () => {
    expect(await syncWith('en')).not.toHaveBeenCalled()
  })

  it('a guest is ready at once and downloads the library only to sign in, here or in another tab', async () => {
    library.session = false
    try {
      for (const signIn of [
        (account: AccountContextValue) => void account.signInWithGoogle(),
        () => void window.dispatchEvent(new StorageEvent('storage', { key: 'sb-x-auth-token', newValue: '{}' })),
      ]) {
        library.loads = 0
        const capture = vi.fn<(account: AccountContextValue) => void>()
        function Grab() {
          capture(useAccount())
          return null
        }
        const account = () => capture.mock.lastCall![0]
        const { unmount } = render(<AccountProvider storage={memoryStorage()} config={{ url: 'http://x', publishableKey: 'k' }}>{() => <Grab />}</AccountProvider>)
        expect(account()).toMatchObject({ enabled: true, loading: false, user: null })
        await new Promise((resolve) => setTimeout(resolve, 20))
        expect(library.loads).toBe(0)
        act(() => signIn(account()))
        await waitFor(() => expect(account().user?.id).toBe('u1'))
        unmount()
      }
    } finally {
      library.session = true
    }
  })

  describe('signing out', () => {
    const data = {
      'hanzivocab.progress': JSON.stringify({ version: 1, items: {}, activity: {} }),
      'hanzivocab.courses': JSON.stringify({ version: 1, courses: {} }),
      'hanzivocab.sync': JSON.stringify({ userId: 'u1', syncedAt: 'T1', dirty: false }),
      'hanzivocab.install': 'kept',
    }
    async function signedIn(storage: ReturnType<typeof memoryStorage>) {
      const capture = vi.fn<(account: AccountContextValue) => void>()
      function Grab() {
        capture(useAccount())
        return null
      }
      const latest = () => capture.mock.lastCall![0]
      render(<AccountProvider storage={storage} config={{ url: 'http://x', publishableKey: 'k' }}>{() => <Grab />}</AccountProvider>)
      await waitFor(() => expect(latest().user?.id).toBe('u1'))
      await new Promise((resolve) => setTimeout(resolve, 20))
      return latest
    }

    it('uploads, clears the learning data before signing out, then reloads so nothing old stays in memory', async () => {
      const reload = vi.fn()
      vi.stubGlobal('location', { ...window.location, reload })
      const { syncUserData } = await import('../sync/sync.ts')
      vi.mocked(syncUserData).mockResolvedValue(false)
      const storage = memoryStorage({ ...data, 'hanzivocab.settings': JSON.stringify({ version: 1, studyLanguage: 'ko', dailyGoal: 50 }) })
      authSignOut.mockReset().mockImplementation(async () => {
        expect(storage.getItem('hanzivocab.progress')).toBeNull()
        return { error: null }
      })
      const account = await signedIn(storage)
      vi.mocked(syncUserData).mockClear()
      await account().signOut()
      expect(syncUserData).toHaveBeenCalled()
      expect(authSignOut).toHaveBeenCalled()
      expect(reload).toHaveBeenCalled()
      expect(storage.getItem('hanzivocab.progress')).toBeNull()
      expect(storage.getItem('hanzivocab.courses')).toBeNull()
      expect(storage.getItem('hanzivocab.sync')).toBeNull()
      expect(storage.getItem('hanzivocab.install')).toBe('kept')
      // Of the settings only the language being studied stays
      expect(loadSettings(storage)).toEqual({ ...DEFAULT_SETTINGS, studyLanguage: 'ko' })
    })

    it('keeps the data and stays signed in when the upload fails', async () => {
      const { syncUserData } = await import('../sync/sync.ts')
      vi.mocked(syncUserData).mockResolvedValue(false)
      authSignOut.mockClear()
      const storage = memoryStorage(data)
      const account = await signedIn(storage)
      vi.mocked(syncUserData).mockRejectedValue(new Error('offline'))
      vi.spyOn(console, 'error').mockImplementation(() => {})
      await expect(account().signOut()).rejects.toThrow()
      expect(authSignOut).not.toHaveBeenCalled()
      expect(storage.getItem('hanzivocab.progress')).not.toBeNull()
    })

    it('syncs again when a change came in during the last upload, and stays signed in if it keeps failing to settle', async () => {
      vi.stubGlobal('location', { ...window.location, reload: vi.fn() })
      const { syncUserData } = await import('../sync/sync.ts')
      vi.mocked(syncUserData).mockResolvedValue(false)
      authSignOut.mockReset().mockResolvedValue({ error: null })
      const storage = memoryStorage(data)
      const account = await signedIn(storage)
      const dirty = () => storage.setItem('hanzivocab.sync', JSON.stringify({ userId: 'u1', syncedAt: 'T2', dirty: true }))
      const clean = () => storage.setItem('hanzivocab.sync', JSON.stringify({ userId: 'u1', syncedAt: 'T3', dirty: false }))
      vi.mocked(syncUserData).mockClear().mockImplementationOnce(async () => (dirty(), false)).mockImplementationOnce(async () => (clean(), false))
      await account().signOut()
      expect(syncUserData).toHaveBeenCalledTimes(2)
      expect(authSignOut).toHaveBeenCalled()

      const storage2 = memoryStorage(data)
      const account2 = await signedIn(storage2)
      authSignOut.mockClear()
      vi.mocked(syncUserData).mockImplementation(async () => (storage2.setItem('hanzivocab.sync', JSON.stringify({ userId: 'u1', syncedAt: 'T4', dirty: true })), false))
      await expect(account2().signOut()).rejects.toThrow()
      expect(authSignOut).not.toHaveBeenCalled()
      expect(storage2.getItem('hanzivocab.progress')).not.toBeNull()
    })

    it('another tab signing out (or a different account) reloads this one', async () => {
      const reload = vi.fn()
      vi.stubGlobal('location', { ...window.location, reload })
      const { syncUserData } = await import('../sync/sync.ts')
      vi.mocked(syncUserData).mockResolvedValue(false)
      await signedIn(memoryStorage(data))
      expect(reload).not.toHaveBeenCalled()
      act(() => authListener.emit('SIGNED_OUT', null))
      expect(reload).toHaveBeenCalled()
    })
  })
})
