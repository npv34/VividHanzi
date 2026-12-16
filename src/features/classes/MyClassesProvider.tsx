import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAccount } from '../account/accountContext.ts'
import { getSupabaseConfig, loadSupabaseClient } from '../account/supabase.ts'
import { ClassesError, myClasses, type ClassesErrorKind, type MyClass } from './classesApi.ts'
import { MyClassesContext } from './useMyClasses.ts'

/** No answer by then counts as a failed load. */
const TIMEOUT_MS = 10_000
const NONE: MyClass[] = []

/** Loads the signed-in user's classes once for the whole app, and again when they come back to it. */
export function MyClassesProvider({ children }: { children: ReactNode }) {
  const { enabled, user } = useAccount()
  const userId = user?.id
  // Kept with its user: another user's list is never shown
  const [loaded, setLoaded] = useState<{ userId: string; classes: MyClass[]; error: ClassesErrorKind | null } | null>(null)
  const latest = useRef(0)
  const reload = useCallback(async (): Promise<MyClass[] | null> => {
    const id = ++latest.current
    const config = getSupabaseConfig()
    if (!enabled || !userId || !config) return []
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ClassesError('network')), TIMEOUT_MS)
      })
      const list = await Promise.race([loadSupabaseClient(config).then(myClasses), timeout])
      if (id !== latest.current) return null
      setLoaded({ userId, classes: list, error: null })
      return list
    } catch (e) {
      if (id !== latest.current) return null
      const error = e instanceof ClassesError ? e.kind : 'unknown'
      // A failed refresh keeps what this user already had
      setLoaded((previous) => ({ userId, classes: previous?.userId === userId ? previous.classes : NONE, error }))
      return null
    } finally {
      clearTimeout(timer)
    }
  }, [enabled, userId])
  const signedIn = enabled && userId !== undefined && getSupabaseConfig() !== null
  useEffect(() => {
    if (!signedIn) return
    // eslint-disable-next-line react/set-state-in-effect -- a server load: state is only set after its await
    void reload()
    const reloadWhenVisible = () => {
      if (document.visibilityState === 'visible') void reload()
    }
    document.addEventListener('visibilitychange', reloadWhenVisible)
    window.addEventListener('online', reloadWhenVisible)
    const counter = latest
    return () => {
      document.removeEventListener('visibilitychange', reloadWhenVisible)
      window.removeEventListener('online', reloadWhenVisible)
      counter.current++ // drops a response that arrives after the user changed
    }
  }, [reload, signedIn])
  const current = signedIn && loaded?.userId === userId ? loaded : null
  const value = useMemo(
    () => ({ classes: current?.classes ?? NONE, error: current?.error ?? null, loading: signedIn && !current, reload }),
    [current, signedIn, reload],
  )
  return <MyClassesContext value={value}>{children}</MyClassesContext>
}
