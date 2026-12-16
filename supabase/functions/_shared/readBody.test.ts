import { describe, expect, it } from 'vitest'
import { MAX_BODY_BYTES, readJsonBody } from './readBody.ts'

describe('readJsonBody', () => {
  const post = (body: BodyInit, headers: Record<string, string> = {}) => new Request('http://x/', { method: 'POST', body, headers, duplex: 'half' } as RequestInit)
  it('parses a body up to 16 KB and returns null for junk', async () => {
    expect(MAX_BODY_BYTES).toBe(16 * 1024)
    expect(await readJsonBody(post('{"peek":true}'))).toEqual({ body: { peek: true } })
    expect(await readJsonBody(post('not json'))).toEqual({ body: null })
    expect(await readJsonBody(new Request('http://x/', { method: 'POST' }))).toEqual({ body: null })
    expect(await readJsonBody(post(`"${'a'.repeat(MAX_BODY_BYTES - 2)}"`))).toEqual({ body: 'a'.repeat(MAX_BODY_BYTES - 2) })
  })
  it('refuses a larger body, by its header or by its actual length', async () => {
    expect(await readJsonBody(post('{}', { 'Content-Length': String(MAX_BODY_BYTES + 1) }))).toEqual({ tooLarge: true })
    expect(await readJsonBody(post(`"${'a'.repeat(MAX_BODY_BYTES)}"`))).toEqual({ tooLarge: true })
  })
  it('counts bytes, not characters', async () => {
    expect(await readJsonBody(post(`"${'好'.repeat(6000)}"`))).toEqual({ tooLarge: true })
  })
  it('stops reading an endless body, and joins a character split between chunks', async () => {
    let chunks = 0
    const endless = new ReadableStream({ pull: (c) => { chunks++; c.enqueue(new Uint8Array(1024)) } })
    expect(await readJsonBody(post(endless))).toEqual({ tooLarge: true })
    expect(chunks).toBeLessThan(20)
    const bytes = new TextEncoder().encode('"好"')
    const split = new ReadableStream({ start: (c) => { c.enqueue(bytes.slice(0, 2)); c.enqueue(bytes.slice(2)); c.close() } })
    expect(await readJsonBody(post(split))).toEqual({ body: '好' })
  })
})
