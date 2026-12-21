import type { SupabaseClient } from '@supabase/supabase-js'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getUiLocale } from '../../i18n/index.ts'
import { getBrowserStorage, type KeyValueStorage } from '../../lib/storage.ts'
import { MyClassesProvider } from '../classes/MyClassesProvider.tsx'
import { clearCachedInsight } from '../insights/insightCache.ts'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../settings/settings.ts'
import { observeStorage } from '../sync/observeStorage.ts'
import { clearSnapshot, isSyncedKey } from '../sync/snapshot.ts'
import { syncUserData } from '../sync/sync.ts'
import { clearSyncState, loadSyncState, markSyncDirty } from '../sync/syncState.ts'
import { AccountContext, type AccountContextValue, type AccountUser, type SyncStatus } from './accountContext.ts'
import { createSupabaseCloud, getSupabaseConfig, isSessionKey, loadSupabaseClient, mayHaveSession, type SupabaseConfig } from './supabase.ts'

const DEFAULT_CONFIG = getSupabaseConfig()

/** Wait after the last change before uploading: a practice session changes progress on every answer. */
const PUSH_DELAY_MS = 3000

type AccountProviderProps = {
  /** Receives the storage the user's data should use. */
  children: (storage: KeyValueStorage | undefined) => ReactNode
  storage?: KeyValueStorage
  /** Supabase project; defaults to the one in `.env.*`. `null` turns accounts off. */
  config?: SupabaseConfig | null
}

/**
 * Optional account and sync. Signed out, everything stays in localStorage as
 * before. Signed in, every change to the user's data is uploaded to Supabase
 * (batched) and, on sign-in or when returning to the app, changes from other
 * devices are downloaded (see sync/syncUserData).
 *
 * The data Providers load only once when they mount, so when a sync changes
 * what is stored they are remounted with a new `key`.
 */
export function AccountProvider({ children, storage, config = DEFAULT_CONFIG }: AccountProviderProps) {
  const baseStorage = storage ?? getBrowserStorage()
  const [dataVersion, setDataVersion] = useState(0)
  const [client, setClient] = useState<SupabaseClient | null>(null)
  const [user, setUser] = useState<AccountUser | null>(null)
  // Guests don't wait for the library, nor download it, until they sign in
  const [wanted, setWanted] = useState(mayHaveSession)
  const [loading, setLoading] = useState(config !== null && wanted)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle')

  const changes = useRef(0)
  const session = useRef<{ client: SupabaseClient; userId: string } | null>(null)
  const running = useRef(false)
  const runAgain = useRef(false)
  // The run in progress: a caller asking meanwhile waits for it (and the run after it)
  const inFlight = useRef<Promise<boolean> | null>(null)
  const pushTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  /** Resolves `true` once the data is uploaded and downloaded, `false` if a run failed. */
  const sync = useCallback((): Promise<boolean> => {
    if (running.current) {
      runAgain.current = true
      return inFlight.current ?? Promise.resolve(false)
    }
    running.current = true
    const run = async (): Promise<boolean> => {
      let ok = true
      try {
        do {
          runAgain.current = false
          const current = session.current
          if (!current) return ok
          setSyncStatus('syncing')
          const localChanged = await syncUserData({
            cloud: createSupabaseCloud(current.client),
            userId: current.userId,
            storage: baseStorage,
            changeCount: () => changes.current,
          })
          if (localChanged) {
            // The UI language is fixed at startup: one that arrived through sync needs a reload to apply
            if (loadSettings(baseStorage).uiLanguage !== getUiLocale()) {
              window.location.reload()
              return ok
            }
            setDataVersion((version) => version + 1)
          }
          setSyncStatus('synced')
        } while (runAgain.current)
      } catch (error) {
        // Offline or Supabase down: changes stay marked as pending and upload next time.
        // Logged so the cause (e.g. a missing table) shows in the browser console.
        console.error('Sync failed', error)
        setSyncStatus('error')
        ok = false
      } finally {
        running.current = false
      }
      return ok
    }
    inFlight.current = run()
    return inFlight.current
  }, [baseStorage])

  // Every change to the user's data is recorded and, when signed in, uploaded shortly after
  const handleChange = useCallback(
    (key: string) => {
      if (!isSyncedKey(key)) return
      changes.current += 1
      markSyncDirty(baseStorage)
      if (!session.current) return
      clearTimeout(pushTimer.current)
      pushTimer.current = setTimeout(() => void sync(), PUSH_DELAY_MS)
    },
    [baseStorage, sync],
  )
  // The storage is created once; change events go through `listener` so the
  // latest handleChange is always used
  const [listener] = useState(createListener)
  useEffect(() => listener.set(handleChange), [listener, handleChange])
  const userStorage = useMemo(
    () => baseStorage && observeStorage(baseStorage, listener.call),
    [baseStorage, listener],
  )

  // Load Supabase and listen to the session. When returning from Google or the
  // email link, the library exchanges the ?code= in the URL and reports the new session here.
  useEffect(() => {
    // Signed in from another tab
    const onStorage = (event: StorageEvent) => isSessionKey(event.key) && event.newValue !== null && setWanted(true)
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  useEffect(() => {
    if (!config || !wanted) return
    let unsubscribe: (() => void) | undefined
    let cancelled = false
    loadSupabaseClient(config)
      .then((loaded) => {
        if (cancelled) return
        setClient(loaded)
        let seenUserId: string | null = null
        const { data } = loaded.auth.onAuthStateChange((_event, authSession) => {
          const authUser = authSession?.user
          // Signed out (here or in another tab) or another account: the data in memory is someone
          // else's now. A reload drops it before it can be written back or uploaded
          if (seenUserId !== null && authUser?.id !== seenUserId) {
            window.location.reload()
            return
          }
          seenUserId = authUser?.id ?? null
          setUser((previous) => {
            if (!authUser) return null
            return previous?.id === authUser.id ? previous : { id: authUser.id, email: authUser.email ?? null }
          })
          setLoading(false)
        })
        unsubscribe = () => data.subscription.unsubscribe()
      })
      .catch(() => setLoading(false))
    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [config, wanted])

  // Signed in: sync now, and again every time the user comes back to the app
  useEffect(() => {
    if (!client || !user) {
      session.current = null
      return
    }
    session.current = { client, userId: user.id }
    removeAuthCodeFromUrl()
    const firstSync = setTimeout(() => void sync(), 0)

    const syncWhenVisible = () => {
      if (document.visibilityState === 'visible') void sync()
    }
    document.addEventListener('visibilitychange', syncWhenVisible)
    window.addEventListener('online', syncWhenVisible)
    return () => {
      document.removeEventListener('visibilitychange', syncWhenVisible)
      window.removeEventListener('online', syncWhenVisible)
      clearTimeout(firstSync)
      clearTimeout(pushTimer.current)
    }
  }, [client, user, sync])

  const value = useMemo<AccountContextValue>(
    () => ({
      enabled: config !== null,
      loading,
      user,
      syncStatus: user ? syncStatus : 'idle',
      signInWithGoogle: async () => {
        if (!config) return
        setWanted(true)
        const { error } = await (await loadSupabaseClient(config)).auth.signInWithOAuth({ provider: 'google', options: { redirectTo: appUrl() } })
        if (error) throw error
      },
      sendEmailLink: async (email) => {
        if (!config) return
        setWanted(true)
        const { error } = await (await loadSupabaseClient(config)).auth.signInWithOtp({ email, options: { emailRedirectTo: appUrl() } })
        if (error) throw error
      },
      signOut: async () => {
        if (!client) return
        // Upload anything pending first: the learning data is then cleared from this
        // browser, so the next account starts clean. Not uploaded: stay signed in, lose nothing.
        clearTimeout(pushTimer.current)
        // A change made during the upload is still pending: one more sync, then give up
        let settled = false
        for (let attempt = 0; attempt < 2 && !settled; attempt++) {
          settled = (await sync()) && !loadSyncState(baseStorage)?.dirty
        }
        if (!settled) throw new Error('sync_failed')
        // Cleared before signing out: the sign-out event reloads the page (here and in other tabs)
        const { studyLanguage } = loadSettings(baseStorage)
        clearSnapshot(baseStorage)
        // The language stays: signing out is not starting over
        if (studyLanguage) saveSettings({ ...DEFAULT_SETTINGS, studyLanguage }, baseStorage)
        clearSyncState(baseStorage)
        clearCachedInsight()
        await client.auth.signOut()
        window.location.reload()
      },
    }),
    [config, loading, user, syncStatus, client, sync, baseStorage],
  )

  return (
    <AccountContext value={value}>
      {/* Outside the key: a sync that remounts the app does not load the classes again */}
      <MyClassesProvider>
        <Fragment key={dataVersion}>{children(userStorage)}</Fragment>
      </MyClassesProvider>
    </AccountContext>
  )
}

/** A function whose behaviour can change without changing its reference. */
function createListener() {
  let handler = (_key: string) => {}
  return {
    call: (key: string) => handler(key),
    set: (next: (key: string) => void) => {
      handler = next
    },
  }
}

/** Where the user lands after signing in: the app's home page. */
function appUrl(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).href
}

/** Removes the one-time ?code= left by sign-in, so it doesn't stay in the address bar. */
function removeAuthCodeFromUrl() {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('code')) return
  url.searchParams.delete('code')
  window.history.replaceState(window.history.state, '', url)
}
