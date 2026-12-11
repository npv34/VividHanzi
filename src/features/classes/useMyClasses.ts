import { useCallback, useEffect, useState } from 'react'
import { useAccount } from '../account/accountContext.ts'
import { getSupabaseConfig, loadSupabaseClient } from '../account/supabase.ts'
import { myClasses, type MyClass } from './classesApi.ts'

/** The signed-in user's classes; empty when signed out or on error. */
export function useMyClasses() {
  const { enabled, user } = useAccount()
  const userId = user?.id
  const [classes, setClasses] = useState<MyClass[]>([])
  const reload = useCallback(async () => {
    const config = getSupabaseConfig()
    if (!enabled || !userId || !config) return setClasses([])
    try {
      setClasses(await myClasses(await loadSupabaseClient(config)))
    } catch {
      setClasses([])
    }
  }, [enabled, userId])
  useEffect(() => {
    void reload()
  }, [reload])
  return { classes, reload }
}
