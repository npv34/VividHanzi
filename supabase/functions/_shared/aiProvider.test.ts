import { afterEach, describe, expect, it, vi } from 'vitest'
import { createProviderCaller, extractJson, loadActiveProvider, providerExtras } from './aiProvider.ts'

const provider = { base_url: 'https://api.example.com/v1/', model: 'm' }
const build = (jsonMode: boolean) => ({
  model: 'm',
  messages: [{ role: 'user' as const, content: 'hi' }],
  max_tokens: 10,
  ...(jsonMode ? { response_format: { type: 'json_object' as const } } : {}),
})
const parse = (reply: unknown) => (reply as { ok?: number } | null)?.ok ?? null
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('createProviderCaller', () => {
  it('posts to chat/completions with the key and returns the parsed result', async () => {
    const fetchMock = vi.fn(async () => ok({ ok: 7 }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await createProviderCaller(provider, 'sk', 'test')(build, parse)).toEqual({ result: 7 })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.example.com/v1/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk')
  })
  it('retries a 400 in JSON mode without response_format', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response('bad', { status: 400 })).mockResolvedValueOnce(ok({ ok: 1 }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await createProviderCaller(provider, 'sk', 'test')(build, parse)).toEqual({ result: 1 })
    const bodies = fetchMock.mock.calls.map((c) => JSON.parse((c[1] as RequestInit).body as string))
    expect(bodies[0].response_format).toEqual({ type: 'json_object' })
    expect('response_format' in bodies[1]).toBe(false)
  })
  it('does not retry other HTTP errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = vi.fn(async () => new Response('x', { status: 500 }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await createProviderCaller(provider, 'sk', 'test')(build, parse)).toEqual({ failure: 'http', status: 500 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('gives timeout on a timeout', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => { throw new DOMException('slow', 'TimeoutError') }))
    expect(await createProviderCaller(provider, 'sk', 'test')(build, parse)).toEqual({ failure: 'timeout' })
  })
  it('gives unparseable on an unusable reply', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => ok({ choices: [] })))
    expect(await createProviderCaller(provider, 'sk', 'test')(build, parse)).toEqual({ failure: 'unparseable' })
  })
})

describe('loadActiveProvider', () => {
  const adminWith = (result: { data: unknown; error: unknown }) => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => result }) }) }),
  })
  it('returns the provider and the key from the env', async () => {
    const row = { base_url: 'u', model: 'm', key_secret: 'AI_KEY_X' }
    expect(await loadActiveProvider(adminWith({ data: row, error: null }), (n) => (n === 'AI_KEY_X' ? 'sk' : undefined))).toEqual({ provider: row, key: 'sk' })
  })
  it('maps the failures', async () => {
    const env = () => 'sk'
    expect(await loadActiveProvider(adminWith({ data: null, error: { code: 'x' } }), env)).toEqual({ error: 'server_error' })
    expect(await loadActiveProvider(adminWith({ data: null, error: null }), env)).toEqual({ error: 'no_provider' })
    expect(await loadActiveProvider(adminWith({ data: { base_url: 'u', model: 'm', key_secret: 'SUPABASE_SERVICE_ROLE_KEY' }, error: null }), env)).toEqual({ error: 'missing_key' })
    expect(await loadActiveProvider(adminWith({ data: { base_url: 'u', model: 'm', key_secret: 'AI_KEY_X' }, error: null }), () => undefined)).toEqual({ error: 'missing_key' })
  })
})

describe('moved helpers', () => {
  it('are exported from _shared', () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(providerExtras('https://api.deepseek.com/v1')).toEqual({ thinking: { type: 'disabled' } })
  })
})
