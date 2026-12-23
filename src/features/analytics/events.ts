import { getSupabaseConfig, type SupabaseConfig } from '../account/supabase.ts'
import type { LanguageCode } from '../../languages/index.ts'
import type { KeyValueStorage } from '../../lib/storage.ts'

/** What is counted (see the learner_events table): never who, never what was answered. */
export type LearnerEvent =
  | { event: 'lesson_open' | 'lesson_exit'; course: string; lesson: string }
  | { event: 'lesson_finish'; course: string; lesson: string; score: number }
  | { event: 'practice_open'; detail: string }

const DEVICE_KEY = 'vividhanzi.device'

/** A random id for this browser, made once: it tells devices apart in the counts and says nothing else. */
export function deviceId(storage: KeyValueStorage = localStorage): string {
  const saved = storage.getItem(DEVICE_KEY)
  if (saved && /^[0-9a-f-]{36}$/u.test(saved)) return saved
  const id = crypto.randomUUID()
  storage.setItem(DEVICE_KEY, id)
  return id
}

type SendDeps = { config?: SupabaseConfig | null; fetchFn?: typeof fetch; storage?: KeyValueStorage }

/**
 * Sends one event, in the background. Without Supabase, or offline, nothing is sent and nothing is kept.
 * shortcut: events made offline are dropped, upgrade to a queue if the counts must include them.
 */
export function sendEvent(event: LearnerEvent, language: LanguageCode, { config = getSupabaseConfig(), fetchFn = fetch, storage }: SendDeps = {}): void {
  if (!config) return
  const row = { device_id: deviceId(storage), language, ...event }
  void fetchFn(`${config.url}/rest/v1/learner_events`, {
    method: 'POST',
    // Kept going when the page is left (an exit is often the last thing)
    keepalive: true,
    headers: {
      apikey: config.publishableKey,
      Authorization: `Bearer ${config.publishableKey}`,
      'Content-Type': 'application/json',
      // Nobody but staff can read the table: ask for nothing back
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(row),
  }).catch(() => {})
}
