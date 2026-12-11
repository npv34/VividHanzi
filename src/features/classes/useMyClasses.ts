import { useCallback, useEffect, useRef, useState } from 'react'
import { useAccount } from '../account/accountContext.ts'
import { getSupabaseConfig, loadSupabaseClient } from '../account/supabase.ts'
import { ClassesError, myClasses, type ClassesErrorKind, type MyClass } from './classesApi.ts'

/** The signed-in user's classes; empty when signed out. `error` is set when loading failed. */
export function useMyClasses() {
  const { enabled, user } = useAccount()
  const userId = user?.id
  const [classes, setClasses] = useState<MyClass[]>([])
  const [error, setError] = useState<ClassesErrorKind | null>(null)
  const latest = useRef(0)
  /** Reloads; returns the list, or null if it failed or a newer reload replaced it. */
  const reload = useCallback(async (): Promise<MyClass[] | null> => {
    const id = ++latest.current
    const config = getSupabaseConfig()
    if (!enabled || !userId || !config) {
      setClasses([])
      setError(null)
      return []
    }
    try {
      const list = await myClasses(await loadSupabaseClient(config))
      if (id !== latest.current) return null
      setClasses(list)
      setError(null)
      return list
    } catch (e) {
      if (id !== latest.current) return null
      setClasses([])
      setError(e instanceof ClassesError ? e.kind : 'unknown')
      return null
    }
  }, [enabled, userId])
  useEffect(() => {
    void reload()
    const counter = latest
    return () => {
      counter.current++ // drops a response that arrives after the user changed
    }
  }, [reload])
  return { classes, error, reload }
}
