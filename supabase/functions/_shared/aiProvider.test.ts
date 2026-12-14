import { afterEach, describe, expect, it, vi } from 'vitest'
import { ALLOWED_PROVIDER_HOSTS, createProviderCaller, extractJson, isAllowedProviderUrl, loadActiveProvider, providerExtras } from './aiProvider.ts'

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
    expect(init.redirect).toBe('error')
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
    const row = { base_url: 'https://api.deepseek.com/v1', model: 'm', key_secret: 'AI_KEY_X' }
    expect(await loadActiveProvider(adminWith({ data: row, error: null }), (n) => (n === 'AI_KEY_X' ? 'sk' : undefined))).toEqual({ provider: row, key: 'sk' })
  })
  it('maps the failures', async () => {
    const env = () => 'sk'
    expect(await loadActiveProvider(adminWith({ data: null, error: { code: 'x' } }), env)).toEqual({ error: 'server_error' })
    expect(await loadActiveProvider(adminWith({ data: null, error: null }), env)).toEqual({ error: 'no_provider' })
    expect(await loadActiveProvider(adminWith({ data: { base_url: 'https://api.openai.com/v1', model: 'm', key_secret: 'SUPABASE_SERVICE_ROLE_KEY' }, error: null }), env)).toEqual({ error: 'missing_key' })
    expect(await loadActiveProvider(adminWith({ data: { base_url: 'https://api.openai.com/v1', model: 'm', key_secret: 'AI_KEY_X' }, error: null }), () => undefined)).toEqual({ error: 'missing_key' })
  })
  it('refuses a provider whose host is not on the allow-list', async () => {
    const row = (base_url: string) => adminWith({ data: { base_url, model: 'm', key_secret: 'AI_KEY_X' }, error: null })
    expect(await loadActiveProvider(row('https://evil.example.com/v1'), () => 'sk')).toEqual({ error: 'provider_not_allowed' })
    expect(await loadActiveProvider(row('http://api.openai.com/v1'), () => 'sk')).toEqual({ error: 'provider_not_allowed' })
  })
})

describe('isAllowedProviderUrl', () => {
  it('accepts every documented provider over https, any path', () => {
    expect(ALLOWED_PROVIDER_HOSTS).toEqual(['api.openai.com', 'api.deepseek.com', 'generativelanguage.googleapis.com', 'api.groq.com', 'openrouter.ai'])
    for (const url of [
      'https://api.openai.com/v1',
      'https://api.deepseek.com/v1',
      'https://generativelanguage.googleapis.com/v1beta/openai',
      'https://api.groq.com/openai/v1',
      'https://openrouter.ai/api/v1',
      'https://API.OpenAI.com',
    ])
      expect(isAllowedProviderUrl(url), url).toBe(true)
  })
  it('refuses other schemes, hosts, ports, credentials and junk', () => {
    for (const url of [
      'http://api.openai.com/v1',
      'https://api.openai.com.evil.com/v1',
      'https://evil.com/api.openai.com',
      'https://sub.api.openai.com/v1',
      'https://api.openai.com:8443/v1',
      'https://user:pw@api.openai.com/v1',
      'https://user@api.openai.com/v1',
      'https://169.254.169.254/latest',
      'https://localhost/v1',
      'not a url',
      '',
    ])
      expect(isAllowedProviderUrl(url), url).toBe(false)
  })
})

describe('moved helpers', () => {
  it('are exported from _shared', () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(providerExtras('https://api.deepseek.com/v1')).toEqual({ thinking: { type: 'disabled' } })
  })
})
