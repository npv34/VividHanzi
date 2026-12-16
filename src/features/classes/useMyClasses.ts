import { useCallback, useEffect, useRef, useState } from 'react'
import { useAccount } from '../account/accountContext.ts'
import { getSupabaseConfig, loadSupabaseClient } from '../account/supabase.ts'
import { ClassesError, myClasses, type ClassesErrorKind, type MyClass } from './classesApi.ts'

/** The signed-in user's classes; empty when signed out. `error` is set when loading failed; `loading` until the first answer. */
export function useMyClasses() {
  const { enabled, user } = useAccount()
  const userId = user?.id
  const [classes, setClasses] = useState<MyClass[]>([])
  const [error, setError] = useState<ClassesErrorKind | null>(null)
  const [loaded, setLoaded] = useState(false)
  const latest = useRef(0)
  /** Reloads; returns the list, or null if it failed or a newer reload replaced it. */
  const reload = useCallback(async (): Promise<MyClass[] | null> => {
    const id = ++latest.current
    const config = getSupabaseConfig()
    // Signed out: the hook returns an empty list without loading (see `signedIn`)
    if (!enabled || !userId || !config) {
      return []
    }
    try {
      const list = await myClasses(await loadSupabaseClient(config))
      if (id !== latest.current) return null
      setClasses(list)
      setError(null)
      setLoaded(true)
      return list
    } catch (e) {
      if (id !== latest.current) return null
      setClasses([])
      setError(e instanceof ClassesError ? e.kind : 'unknown')
      setLoaded(true)
      return null
    }
  }, [enabled, userId])
  // Signed out there is nothing to load: the empty list is derived, not set from the effect
  const signedIn = enabled && userId !== undefined && getSupabaseConfig() !== null
  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect -- a server load: state is only set after its await
    if (signedIn) void reload()
    const counter = latest
    return () => {
      counter.current++ // drops a response that arrives after the user changed
    }
  }, [reload, signedIn])
  return { classes: signedIn ? classes : [], error: signedIn ? error : null, loading: signedIn && !loaded, reload }
}
