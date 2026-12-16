/** Provider calling shared by the AI Edge Functions. Plain TypeScript so that vitest can test it. */

/** OpenAI-compatible chat request body. */
export type ChatRequest = {
  model: string
  messages: { role: 'system' | 'user'; content: string }[]
  max_tokens: number
  response_format?: { type: 'json_object' }
}

// Same pattern as the SQL check on the key_secret column.
const KEY_SECRET = /^AI_KEY_[A-Z0-9_]+$/
export const isAllowedKeySecret = (name: string): boolean => KEY_SECRET.test(name)

/** The provider hosts documented in docs/ADMIN.md. The key is only ever sent to one of these. */
export const ALLOWED_PROVIDER_HOSTS = ['api.openai.com', 'api.deepseek.com', 'generativelanguage.googleapis.com', 'api.groq.com', 'openrouter.ai']

/** https, an allowed host with no port, no credentials; any path. */
export function isAllowedProviderUrl(url: string): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  return u.protocol === 'https:' && u.username === '' && u.password === '' && ALLOWED_PROVIDER_HOSTS.includes(u.host)
}

export function extractJson(text: string): unknown {
  const candidates = [text, text.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1], text.match(/\{[\s\S]*\}/)?.[0]]
  for (const c of candidates) {
    if (!c) continue
    try {
      return JSON.parse(c)
    } catch {
      // try the next candidate
    }
  }
  return null
}

/**
 * Provider-specific fields added to every request. DeepSeek models think by
 * default and their thinking counts against max_tokens: a long extraction then
 * ends with finish_reason "length" and no answer, so thinking is turned off.
 */
export function providerExtras(baseUrl: string): Record<string, unknown> {
  let host = ''
  try {
    host = new URL(baseUrl).hostname
  } catch {
    return {}
  }
  return host === 'api.deepseek.com' ? { thinking: { type: 'disabled' } } : {}
}

export type ProviderOutcome<T> = { result: T } | { failure: 'http' | 'fetch' | 'timeout' | 'unparseable'; status?: number }

/** `label` only tags the log lines. A 400 in JSON mode is retried once without response_format. */
export function createProviderCaller(provider: { base_url: string; model: string }, key: string, label: string, timeoutMs = 60_000) {
  const callProvider = async <T>(build: (jsonMode: boolean) => ChatRequest, parse: (reply: unknown) => T | null, jsonMode: boolean): Promise<ProviderOutcome<T>> => {
    try {
      const res = await fetch(`${String(provider.base_url).replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ ...build(jsonMode), ...providerExtras(String(provider.base_url)) }),
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'error', // a redirect must not carry the key to another host
      })
      if (!res.ok) {
        // Status only: the provider's body may echo the prompt
        console.error('provider http error', label, res.status)
        return { failure: 'http', status: res.status }
      }
      const reply = await res.json()
      const result = parse(reply)
      if (!result) {
        const choice = (reply as { choices?: { finish_reason?: unknown; message?: { content?: unknown } }[] } | null)?.choices?.[0]
        const content = choice?.message?.content
        console.error('provider reply unusable', label, choice?.finish_reason, typeof content === 'string' ? content.length : typeof content)
      }
      return result ? { result } : { failure: 'unparseable' }
    } catch (e) {
      console.error('provider fetch failed', label, (e as Error)?.name)
      return { failure: (e as Error)?.name === 'TimeoutError' ? 'timeout' : 'fetch' }
    }
  }
  return async <T>(build: (jsonMode: boolean) => ChatRequest, parse: (reply: unknown) => T | null): Promise<ProviderOutcome<T>> => {
    const outcome = await callProvider(build, parse, true)
    if ('failure' in outcome && outcome.failure === 'http' && outcome.status === 400) {
      return callProvider(build, parse, false) // some providers reject response_format
    }
    return outcome
  }
}

type ProviderRow = { base_url: string; model: string; key_secret: string }
// Loosely typed on purpose: matching the generic SupabaseClient against a structural type hits TS2589.
// oxlint-disable-next-line typescript/no-explicit-any
type AdminClient = { from(table: 'ai_providers'): any }

/** The active provider and its key. `env` reads a function secret (Deno.env.get), passed in to keep this file Deno-free. */
export async function loadActiveProvider(
  admin: AdminClient,
  env: (name: string) => string | undefined,
): Promise<{ provider: ProviderRow; key: string } | { error: 'no_provider' | 'provider_not_allowed' | 'missing_key' | 'server_error' }> {
  const { data, error } = await admin.from('ai_providers').select('base_url, model, key_secret').eq('is_active', true).maybeSingle()
  if (error) return { error: 'server_error' }
  const provider = data as ProviderRow | null
  if (!provider) return { error: 'no_provider' }
  if (!isAllowedProviderUrl(provider.base_url)) return { error: 'provider_not_allowed' }
  const key = isAllowedKeySecret(provider.key_secret) ? env(provider.key_secret) : undefined
  if (!key) return { error: 'missing_key' }
  return { provider, key }
}
