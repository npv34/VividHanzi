import { readJson, writeJson, type KeyValueStorage } from '../../lib/storage.ts'
import { REMINDER_CACHE, reminderKey, type SavedReminder } from '../../sw/reminder.ts'
import { getSupabaseConfig, type SupabaseConfig } from '../account/supabase.ts'
import { isIos, isStandalone } from '../install/install.ts'

/** What the reminder will say, in the learner's language (see src/sw/reminder.ts). */
export type ReminderWords = Omit<SavedReminder, 'studiedOn'>

/** On this device only: another one has its own notifications. */
const STORAGE_KEY = 'hanzivocab.reminder'
interface Saved {
  hour: number
  /** What the server was last told, to tell it only of changes. */
  told?: string
}

type RemindersDeps = {
  publicKey: string
  config: SupabaseConfig
  storage?: KeyValueStorage | undefined
  fetchFn?: typeof fetch
  registration: () => Promise<ServiceWorkerRegistration | undefined>
  permission: () => NotificationPermission
  askPermission: () => Promise<NotificationPermission>
  saveWords: (words: SavedReminder) => Promise<void>
  timezone: () => string
}

const sameBytes = (a: ArrayBuffer | null, b: Uint8Array) => a !== null && new Uint8Array(a).join() === b.join()
const fromBase64url = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0))

/**
 * The daily study reminder of this device. The server keeps the address the browser gave for its
 * notifications, the hour, the timezone and the last day studied: no name, no account.
 */
export function createReminders({ publicKey, config, storage, fetchFn = fetch, registration, permission, askPermission, saveWords, timezone }: RemindersDeps) {
  const read = (): Saved | undefined => {
    const saved = readJson(STORAGE_KEY, storage) as Partial<Saved> | null
    return saved && Number.isInteger(saved.hour) && saved.hour! >= 0 && saved.hour! <= 23 ? (saved as Saved) : undefined
  }
  const call = async (name: string, body: Record<string, unknown>) => {
    const response = await fetchFn(`${config.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: config.publishableKey, Authorization: `Bearer ${config.publishableKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!response.ok) throw new Error(`${name}: ${response.status}`)
  }

  /** Subscribes if need be and tells the server, unless it knows already. */
  const tell = async (hour: number, studiedOn: string | null, before?: string): Promise<string> => {
    const worker = await registration()
    if (!worker) throw new Error('no service worker')
    const serverKey = fromBase64url(publicKey)
    let subscription = await worker.pushManager.getSubscription()
    // Made with an older key of the centre: the push server would refuse the new one
    if (subscription && !sameBytes(subscription.options.applicationServerKey, serverKey)) {
      await subscription.unsubscribe()
      subscription = null
    }
    subscription ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: serverKey })
    const body = { p_endpoint: subscription.endpoint, p_hour: hour, p_timezone: timezone(), p_studied_on: studiedOn }
    const now = Object.values(body).join('|')
    if (now !== before) await call('save_study_reminder', body)
    return now
  }

  // One at a time: turning it off must not be undone by a change still on its way
  let last: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(run: () => Promise<T>): Promise<T> => {
    const result = last.then(run, run)
    last = result.catch(() => {})
    return result
  }

  return {
    /** The hour of the reminder; undefined when it is off. */
    hour: () => read()?.hour,

    /** Turns it on, or moves it to another hour. Call it from a tap: browsers ask for permission only then. */
    async turnOn(hour: number, words: ReminderWords, studiedOn: string | null): Promise<'on' | 'denied' | 'failed'> {
      // Not in turn: the browser only asks right after the tap
      if (permission() !== 'granted' && (await askPermission()) !== 'granted') return 'denied'
      return inTurn(async () => {
        try {
          await saveWords({ ...words, studiedOn })
          writeJson(STORAGE_KEY, { hour, told: await tell(hour, studiedOn) }, storage)
          return 'on'
        } catch {
          return 'failed'
        }
      })
    },

    turnOff: (): Promise<void> => inTurn(async () => {
      writeJson(STORAGE_KEY, null, storage)
      const subscription = await (await registration())?.pushManager.getSubscription()
      if (!subscription) return
      // Offline: the address no longer works once unsubscribed, and the server drops it at the next reminder
      await call('delete_study_reminder', { p_endpoint: subscription.endpoint }).catch(() => {})
      await subscription.unsubscribe()
    }),

    /** Keeps the words and the last day studied up to date while the reminder is on. */
    keepUp: (words: ReminderWords, studiedOn: string | null): Promise<void> => inTurn(async () => {
      const saved = read()
      if (!saved) return
      if (permission() !== 'granted') {
        // Blocked in the browser's settings since
        writeJson(STORAGE_KEY, null, storage)
        return
      }
      try {
        await saveWords({ ...words, studiedOn })
        writeJson(STORAGE_KEY, { hour: saved.hour, told: await tell(saved.hour, studiedOn, saved.told) }, storage)
      } catch {
        // Offline: told at the next change, or the next time the app opens
      }
    }),
  }
}
export type Reminders = ReturnType<typeof createReminders>

export const hourLabel = (hour: number) => `${hour}:00`

/** Whether this browser can be reminded; `install`: an iPhone needs the app on its home screen first. */
export function reminderSupport(): 'ready' | 'install' | 'unsupported' {
  if (isIos(navigator) && !isStandalone()) return 'install'
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window ? 'ready' : 'unsupported'
}

const publicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined
const config = getSupabaseConfig()

/** Undefined where the centre has not set reminders up (docs/REMINDERS.md): the setting is then not shown. */
export const reminders: Reminders | undefined =
  publicKey && config
    ? createReminders({
        publicKey,
        config,
        registration: () => navigator.serviceWorker.getRegistration(),
        permission: () => Notification.permission,
        askPermission: () => Notification.requestPermission(),
        saveWords: async (words) => (await caches.open(REMINDER_CACHE)).put(reminderKey(new URL(import.meta.env.BASE_URL, location.origin).href), new Response(JSON.stringify(words))),
        timezone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
    : undefined
