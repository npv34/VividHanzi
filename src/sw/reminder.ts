import { toDateKey } from '../lib/dates.ts'

/** Where the app leaves the words of the next reminder for the service worker, which cannot read localStorage. Not "vividhanzi-…": those are cleared with each version (isOldAppCache). */
export const REMINDER_CACHE = 'butson-reminder'
/** Its key in the cache, under the address of the app: a cache reads a bare name from the page that asks, and every page has its own. */
export const reminderKey = (appAddress: string) => new URL('reminder.json', appAddress).href

/** The reminder in the learner's language, written by the app each time something changes. It never leaves the device. */
export interface SavedReminder {
  title: string
  streakText: string
  generalText: string
  studiedText: string
  /** The last day studied, as a date key. */
  studiedOn: string | null
  /** The last day on which the streak can still be kept. */
  aliveUntil: string | null
}

/** What a reminder says when it arrives. The push itself carries no text. */
export function reminderText(saved: SavedReminder | undefined, now: Date): { title: string; body: string } {
  if (!saved) return { title: 'Bút Son', body: 'Dành vài phút học hôm nay nhé.' }
  const { title, studiedOn } = saved
  if (studiedOn === toDateKey(now)) return { title, body: saved.studiedText }
  const alive = saved.aliveUntil !== null && toDateKey(now) <= saved.aliveUntil
  return { title, body: alive ? saved.streakText : saved.generalText }
}
