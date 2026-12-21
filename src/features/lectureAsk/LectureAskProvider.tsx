import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useAccount } from '../account/accountContext.ts'
import { getSupabaseConfig, loadSupabaseClient } from '../account/supabase.ts'
import type { LectureBlock } from '../content/lecture.ts'
import { peekLectureAsk } from './lectureAsk.ts'
import { LectureAskContext } from './lectureAskContext.ts'

const subscribeOnline = (notify: () => void) => {
  window.addEventListener('online', notify)
  window.addEventListener('offline', notify)
  return () => {
    window.removeEventListener('online', notify)
    window.removeEventListener('offline', notify)
  }
}
const isOnline = () => navigator.onLine

/** Asks the function once whether asking is on and how many questions are left; its blocks share the answer. */
export function LectureAskProvider({ lesson, inviteOn, children }: { lesson: string; inviteOn?: LectureBlock | undefined; children: ReactNode }) {
  const { enabled, loading, user } = useAccount()
  const userId = user?.id ?? ''
  const online = useSyncExternalStore(subscribeOnline, isOnline)
  const [peek, setPeek] = useState<{ on: boolean; remaining?: number } | null>(null)
  const peeked = useRef<string>(undefined)
  const config = enabled ? getSupabaseConfig() : null

  useEffect(() => {
    if (!config || loading || !online || peeked.current === userId) return
    peeked.current = userId // once per lecture (and per user), also under StrictMode
    void (async () => {
      try {
        setPeek(await peekLectureAsk(await loadSupabaseClient(config)).then(({ enabled: on, remaining }) => ({ on, remaining })))
      } catch {
        // Offline meanwhile: try again when the network is back. Online: no button, rather than a broken one.
        if (navigator.onLine) setPeek({ on: false })
        else peeked.current = undefined
      }
    })()
  }, [config, loading, online, userId])

  const status = !config || peek?.on === false ? 'off' : loading || (peek === null && online) ? 'loading' : 'on'
  const value = {
    status,
    online,
    signedIn: userId !== '',
    lesson,
    inviteOn,
    remaining: peek?.remaining,
    setRemaining: (remaining: number) => setPeek((p) => ({ on: true, ...p, remaining })),
    hide: () => setPeek({ on: false }),
    client: () => loadSupabaseClient(config!),
  } as const
  return <LectureAskContext value={value}>{children}</LectureAskContext>
}
