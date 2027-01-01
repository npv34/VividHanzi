import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { isOldAppCache } from '../../sw/precache.ts'
import { REMINDER_CACHE } from '../../sw/reminder.ts'
import { createReminders, type ReminderWords } from './reminders.ts'

const words: ReminderWords = { title: 'Bút Son', streakText: 's', generalText: 'g', studiedText: 'd', aliveUntil: null }
const config = { url: 'https://x.supabase.co', publishableKey: 'k' }

function setup({ permission = 'granted', asked = 'granted' }: { permission?: NotificationPermission; asked?: NotificationPermission } = {}) {
  let subscription: { endpoint: string; options: { applicationServerKey: ArrayBuffer }; unsubscribe: () => Promise<boolean> } | null = null
  let n = 0
  const subscribe = vi.fn(async (_options?: PushSubscriptionOptionsInit) => {
    subscription = { endpoint: `https://fcm.googleapis.com/${++n}`, options: { applicationServerKey: Uint8Array.from([4, 249]).buffer }, unsubscribe: vi.fn(async () => ((subscription = null), true)) }
    return subscription
  })
  const registration = { pushManager: { getSubscription: async () => subscription, subscribe } } as unknown as ServiceWorkerRegistration
  const fetchFn = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }))
  const storage = memoryStorage()
  const saved: unknown[] = []
  const state = { permission }
  const reminders = createReminders({
    publicKey: 'BPk', config, storage, fetchFn: fetchFn as unknown as typeof fetch,
    registration: async () => registration,
    permission: () => state.permission,
    askPermission: async () => (state.permission = asked),
    saveWords: async (value) => void saved.push(value),
    timezone: () => 'Asia/Ho_Chi_Minh',
  })
  const calls = () => fetchFn.mock.calls.map(([url, init]) => [url.split('/').at(-1), JSON.parse(init.body as string) as Record<string, unknown>])
  return { reminders, calls, fetchFn, subscribe, saved, storage, state, lose: () => (subscription = null), madeWith: (key: Uint8Array<ArrayBuffer>) => (subscription!.options.applicationServerKey = key.buffer) }
}

describe('reminders', () => {
  beforeEach(() => vi.useRealTimers())

  it('turned on: asks, subscribes, and tells the server the hour, the timezone and the last day studied, nothing else', async () => {
    const s = setup({ permission: 'default', asked: 'granted' })
    expect(s.reminders.hour()).toBeUndefined()
    expect(await s.reminders.turnOn(19, words, '2027-01-05')).toBe('on')
    expect(s.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: Uint8Array.from([4, 249]) })
    expect(s.calls()).toEqual([['save_study_reminder', { p_endpoint: 'https://fcm.googleapis.com/1', p_hour: 19, p_timezone: 'Asia/Ho_Chi_Minh', p_studied_on: '2027-01-05' }]])
    expect(s.reminders.hour()).toBe(19)
    expect(s.saved).toEqual([{ ...words, studiedOn: '2027-01-05' }])
  })

  it('refused: stays off and nothing is sent', async () => {
    const s = setup({ permission: 'default', asked: 'denied' })
    expect(await s.reminders.turnOn(19, words, null)).toBe('denied')
    expect(s.reminders.hour()).toBeUndefined()
    expect(s.fetchFn).not.toHaveBeenCalled()
  })

  it('the server not reached: says so, and is not shown as on', async () => {
    const s = setup()
    s.fetchFn.mockRejectedValueOnce(new TypeError('offline'))
    expect(await s.reminders.turnOn(19, words, null)).toBe('failed')
    expect(s.reminders.hour()).toBeUndefined()
  })

  it('keeping up tells the server only of a change, and tries again after a failure', async () => {
    const s = setup()
    await s.reminders.turnOn(19, words, '2027-01-04')
    await s.reminders.keepUp(words, '2027-01-04')
    expect(s.calls()).toHaveLength(1)
    s.fetchFn.mockRejectedValueOnce(new TypeError('offline'))
    await s.reminders.keepUp(words, '2027-01-05')
    await s.reminders.keepUp(words, '2027-01-05')
    expect(s.calls()).toHaveLength(3)
    expect(s.calls()[2]![1]).toMatchObject({ p_studied_on: '2027-01-05' })
    // The words on the device follow every time, offline too
    expect(s.saved).toHaveLength(4)
  })

  it('a subscription the browser dropped is made again; one the learner blocked turns the reminder off', async () => {
    const s = setup()
    await s.reminders.turnOn(19, words, null)
    s.lose()
    await s.reminders.keepUp(words, null)
    expect(s.calls().at(-1)![1]).toMatchObject({ p_endpoint: 'https://fcm.googleapis.com/2', p_hour: 19 })
    s.state.permission = 'denied'
    await s.reminders.keepUp(words, null)
    expect(s.reminders.hour()).toBeUndefined()
  })

  it('off while it was never turned on: nothing is asked or sent', async () => {
    const s = setup()
    await s.reminders.keepUp(words, '2027-01-05')
    expect(s.subscribe).not.toHaveBeenCalled()
    expect(s.fetchFn).not.toHaveBeenCalled()
  })

  it('turned off: the server forgets the device, which stops listening even when offline', async () => {
    const s = setup()
    await s.reminders.turnOn(19, words, null)
    s.fetchFn.mockRejectedValueOnce(new TypeError('offline'))
    await s.reminders.turnOff()
    expect(s.calls().at(-1)).toEqual(['delete_study_reminder', { p_endpoint: 'https://fcm.googleapis.com/1' }])
    expect(s.reminders.hour()).toBeUndefined()
    await s.reminders.turnOn(8, words, null)
    expect(s.calls().at(-1)![1]).toMatchObject({ p_endpoint: 'https://fcm.googleapis.com/2', p_hour: 8 })
  })

  it('turned off while a change is on its way, it stays off; moved meanwhile, the server has the new hour', async () => {
    const s = setup()
    await s.reminders.turnOn(19, words, null)
    await Promise.all([s.reminders.keepUp(words, '2027-01-05'), s.reminders.turnOff(), s.reminders.keepUp(words, '2027-01-05')])
    expect(s.reminders.hour()).toBeUndefined()
    expect(s.calls().at(-1)![0]).toBe('delete_study_reminder')
    await s.reminders.turnOn(19, words, null)
    await Promise.all([s.reminders.keepUp(words, '2027-01-06'), s.reminders.turnOn(7, words, '2027-01-06')])
    expect(s.reminders.hour()).toBe(7)
    expect(s.calls().at(-1)![1]).toMatchObject({ p_hour: 7 })
  })

  it('a subscription made with another key of the centre is made again', async () => {
    const s = setup()
    await s.reminders.turnOn(19, words, null)
    s.madeWith(Uint8Array.from([1, 2]))
    await s.reminders.keepUp(words, null)
    expect(s.calls().at(-1)![1]).toMatchObject({ p_endpoint: 'https://fcm.googleapis.com/2' })
  })

  it('its words outlive a new version of the app', () => {
    expect(isOldAppCache(REMINDER_CACHE, 'vividhanzi-new', 'vividhanzi-runtime')).toBe(false)
  })
})
