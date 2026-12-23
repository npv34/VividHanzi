import { describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { deviceId, sendEvent } from './events.ts'

const config = { url: 'https://x.supabase.co', publishableKey: 'pk' }

describe('deviceId', () => {
  it('is made once per browser', () => {
    const storage = memoryStorage()
    const id = deviceId(storage)
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect(deviceId(storage)).toBe(id)
    expect(deviceId(memoryStorage())).not.toBe(id)
  })
})

describe('sendEvent', () => {
  it('posts the event with the device and the language, asking for nothing back', async () => {
    const storage = memoryStorage()
    const fetchFn = vi.fn(async () => new Response(null, { status: 201 }))
    sendEvent({ event: 'lesson_finish', course: 'k', lesson: 'l1~a', score: 0.8 }, 'zh', { config, fetchFn, storage })
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://x.supabase.co/rest/v1/learner_events')
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('Prefer')).toBe('return=minimal')
    expect(JSON.parse(String(init.body))).toEqual({ device_id: deviceId(storage), language: 'zh', event: 'lesson_finish', course: 'k', lesson: 'l1~a', score: 0.8 })
  })

  it('sends nothing without Supabase, and a failure goes unnoticed', async () => {
    const fetchFn = vi.fn(async () => Promise.reject(new Error('offline')))
    sendEvent({ event: 'practice_open', detail: 'listening' }, 'ko', { config: null, fetchFn })
    expect(fetchFn).not.toHaveBeenCalled()
    expect(() => sendEvent({ event: 'practice_open', detail: 'listening' }, 'ko', { config, fetchFn, storage: memoryStorage() })).not.toThrow()
    await Promise.resolve()
  })
})
