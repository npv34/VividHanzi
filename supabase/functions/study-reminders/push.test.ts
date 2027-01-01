import { describe, expect, it, vi } from 'vitest'
import { generateVapidKeys, sameSecret, sendAll, vapidAuthorization } from './push.ts'

const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString()) as Record<string, unknown>

describe('vapidAuthorization', () => {
  it('signs who sends, to which push server, for a short time; the public key checks it', async () => {
    const keys = await generateVapidKeys()
    const now = new Date('2027-01-05T12:00:00Z')
    const header = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', { ...keys, subject: 'https://example.com' }, now)
    const [, jwt, key] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!
    expect(key).toBe(keys.publicKey)
    const [head, claims, signature] = jwt!.split('.')
    expect(decode(head!)).toEqual({ typ: 'JWT', alg: 'ES256' })
    expect(decode(claims!)).toEqual({ aud: 'https://fcm.googleapis.com', exp: now.getTime() / 1000 + 12 * 3600, sub: 'https://example.com' })
    const publicKey = await crypto.subtle.importKey('raw', Buffer.from(keys.publicKey, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, Buffer.from(signature!, 'base64url'), new TextEncoder().encode(`${head}.${claims}`))).toBe(true)
  })
})

describe('sendAll', () => {
  it('sends nothing but the knock itself, and names the devices that are gone', async () => {
    const vapid = { ...(await generateVapidKeys()), subject: 'https://example.com' }
    const answers: Record<string, () => Promise<Response>> = {
      'https://fcm.googleapis.com/ok': async () => new Response(null, { status: 201 }),
      'https://fcm.googleapis.com/gone': async () => new Response(null, { status: 410 }),
      'https://fcm.googleapis.com/unknown': async () => new Response(null, { status: 404 }),
      'https://fcm.googleapis.com/busy': async () => new Response(null, { status: 429 }),
      'https://fcm.googleapis.com/down': async () => { throw new TypeError('network') },
    }
    const fetchFn = vi.fn((url: string | URL | Request) => answers[String(url)]!())
    const sorted = Object.fromEntries(Object.entries(await sendAll(Object.keys(answers), vapid, fetchFn as typeof fetch)).map(([name, devices]) => [name, [...devices].sort()]))
    // Sent side by side: the answers come in any order
    expect(sorted).toEqual({ sent: ['https://fcm.googleapis.com/ok'], failed: ['https://fcm.googleapis.com/busy', 'https://fcm.googleapis.com/down'], gone: ['https://fcm.googleapis.com/gone', 'https://fcm.googleapis.com/unknown'] })
    const init = (fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(init.method).toBe('POST')
    expect(init.body).toBeUndefined()
    expect(init.redirect).toBe('error')
    expect(init.headers).toMatchObject({ TTL: '14400', Topic: 'study', Authorization: expect.stringMatching(/^vapid t=/) })
  })
})

describe('sameSecret', () => {
  it('needs the whole secret, and one to be set', async () => {
    expect(await sameSecret('abc', 'abc')).toBe(true)
    expect(await sameSecret('abd', 'abc')).toBe(false)
    expect(await sameSecret('', '')).toBe(false)
    expect(await sameSecret(null, undefined)).toBe(false)
  })
})
