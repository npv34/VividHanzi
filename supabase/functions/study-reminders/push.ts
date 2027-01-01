/** Web Push without a message: the phone is only woken, and writes the reminder itself (src/sw/reminder.ts). Plain TypeScript so that vitest can test it. */

export type VapidKeys = { publicKey: string; privateKey: string }
export type Vapid = VapidKeys & { /** Who sends, for the push servers: an https address or mailto:. */ subject: string }

/** Node and Deno name this type differently. */
type Key = Awaited<ReturnType<typeof crypto.subtle.importKey>>

const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' } as const
/** A phone switched off gets the reminder when it is back within this time, not the next morning. */
const KEEP_SECONDS = 4 * 3600
const AT_ONCE = 20
const TIMEOUT_MS = 10_000

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
const fromBase64url = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0))
const encode = (value: unknown) => base64url(new TextEncoder().encode(JSON.stringify(value)))

/** A key pair in the usual form for Web Push: the uncompressed point, and the private number. */
export async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = (await crypto.subtle.generateKey(ECDSA, true, ['sign', 'verify'])) as { publicKey: Key; privateKey: Key }
  const raw = (await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer
  const jwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as { d?: string }
  return { publicKey: base64url(new Uint8Array(raw)), privateKey: jwk.d! }
}

/** The Authorization header that proves to the push server who sends (RFC 8292). */
export async function vapidAuthorization(endpoint: string, { publicKey, privateKey, subject }: Vapid, now = new Date()): Promise<string> {
  const point = fromBase64url(publicKey)
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: base64url(point.slice(1, 33)), y: base64url(point.slice(33, 65)), d: privateKey }, ECDSA, false, ['sign'])
  const claims = `${encode({ typ: 'JWT', alg: 'ES256' })}.${encode({ aud: new URL(endpoint).origin, exp: Math.floor(now.getTime() / 1000) + 12 * 3600, sub: subject })}`
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(claims))
  return `vapid t=${claims}.${base64url(new Uint8Array(signature))}, k=${publicKey}`
}

/** Wakes each device; `gone` are those that turned notifications off or removed the app. */
export async function sendAll(endpoints: readonly string[], vapid: Vapid, fetchFn: typeof fetch = fetch): Promise<{ sent: number; failed: number; gone: string[] }> {
  const result = { sent: 0, failed: 0, gone: [] as string[] }
  const send = async (endpoint: string) => {
    try {
      const response = await fetchFn(endpoint, {
        method: 'POST',
        // Topic: a reminder not delivered yet is replaced by the next one
        headers: { Authorization: await vapidAuthorization(endpoint, vapid), TTL: String(KEEP_SECONDS), Topic: 'study', Urgency: 'normal' },
        // Never on to another address than the one that was checked
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (response.status === 404 || response.status === 410) result.gone.push(endpoint)
      else if (response.ok) result.sent += 1
      else result.failed += 1
    } catch {
      result.failed += 1
    }
  }
  for (let at = 0; at < endpoints.length; at += AT_ONCE) await Promise.all(endpoints.slice(at, at + AT_ONCE).map(send))
  return result
}

/** Compares hashes, so the time taken tells nothing about the secret. */
export async function sameSecret(given: string | null | undefined, expected: string | undefined): Promise<boolean> {
  if (!given || !expected) return false
  const hash = async (text: string) => base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))
  return (await hash(given)) === (await hash(expected))
}
