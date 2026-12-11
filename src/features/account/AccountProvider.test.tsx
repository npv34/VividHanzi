import { render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getUiLocale } from '../../i18n/index.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { useAccount, type AccountContextValue } from './accountContext.ts'
import { AccountProvider } from './AccountProvider.tsx'

const authSignOut = vi.hoisted(() => vi.fn(async () => ({ error: null })))
vi.mock('../sync/sync.ts', () => ({ syncUserData: vi.fn(async () => true) }))
vi.mock('./supabase.ts', () => ({
  getSupabaseConfig: () => null,
  createSupabaseCloud: () => ({}),
  loadSupabaseClient: async () => ({
    auth: {
      signOut: authSignOut,
      onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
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

  describe('signing out', () => {
    const data = {
      'hanzivocab.progress': JSON.stringify({ version: 1, items: {}, activity: {} }),
      'hanzivocab.courses': JSON.stringify({ version: 1, courses: {} }),
      'hanzivocab.sync': JSON.stringify({ userId: 'u1', syncedAt: 'T1', dirty: false }),
      'hanzivocab.install': 'kept',
    }
    async function signedIn(storage: ReturnType<typeof memoryStorage>) {
      let account!: AccountContextValue
      function Grab() {
        account = useAccount()
        return null
      }
      render(<AccountProvider storage={storage} config={{ url: 'http://x', publishableKey: 'k' }}>{() => <Grab />}</AccountProvider>)
      await waitFor(() => expect(account.user?.id).toBe('u1'))
      await new Promise((resolve) => setTimeout(resolve, 20))
      return () => account
    }

    it('uploads, then clears the learning data from this browser so the next account starts clean', async () => {
      const { syncUserData } = await import('../sync/sync.ts')
      vi.mocked(syncUserData).mockResolvedValue(false)
      authSignOut.mockClear()
      const storage = memoryStorage(data)
      const account = await signedIn(storage)
      vi.mocked(syncUserData).mockClear()
      await account().signOut()
      expect(syncUserData).toHaveBeenCalled()
      expect(authSignOut).toHaveBeenCalled()
      expect(storage.getItem('hanzivocab.progress')).toBeNull()
      expect(storage.getItem('hanzivocab.courses')).toBeNull()
      expect(storage.getItem('hanzivocab.sync')).toBeNull()
      expect(storage.getItem('hanzivocab.install')).toBe('kept')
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
  })
})
