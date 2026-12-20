/**
 * The speech providers behind one shape (docs/superpowers/specs/2026-12-17-tts-audio-design.md).
 * Plain TypeScript (no Deno APIs) so that vitest can test it.
 */

import { parseClips, type Clip, type ClipTimings } from './clipKey.ts'

export type ProviderId = 'azure' | 'elevenlabs'
export type Voice = { id: string; name: string; gender: 'female' | 'male' | 'neutral'; lang: 'zh' | 'vi' | 'ko' | 'any' }
export type ProviderSettings = { provider: ProviderId; azure_region: string; elevenlabs_model: string }

/** A model ElevenLabs can read with, and whether it reads both languages of the app. */
export type Model = { id: string; name: string; zh: boolean; vi: boolean }

/** What the admin may send. */
export type TtsRequest =
  | { action: 'voices'; provider: ProviderId }
  | { action: 'models'; provider: 'elevenlabs' }
  | { action: 'check'; provider: 'elevenlabs' }
  | { action: 'generate'; clips: Clip[] }
  | { action: 'preview'; provider: ProviderId; voice: string; lang: 'zh' | 'vi' | 'ko'; text: string; rate: number }

export const PREVIEW_MAX = 200
const PROVIDERS: readonly ProviderId[] = ['azure', 'elevenlabs']
const VOICE_ID = /^[A-Za-z0-9_:-]{1,100}$/

export function parseTtsRequest(body: unknown): TtsRequest | null {
  if (typeof body !== 'object' || body === null) return null
  const { action, provider, voice, lang, text, rate } = body as Record<string, unknown>
  if (action === 'generate') {
    const clips = parseClips((body as { clips?: unknown }).clips)
    return clips && { action, clips }
  }
  if (!PROVIDERS.includes(provider as ProviderId)) return null
  if (action === 'voices') return { action, provider: provider as ProviderId }
  if (action === 'models' || action === 'check') return provider === 'elevenlabs' ? { action, provider } : null
  if (action !== 'preview') return null
  if (typeof voice !== 'string' || !VOICE_ID.test(voice) || (lang !== 'zh' && lang !== 'vi' && lang !== 'ko')) return null
  if (typeof text !== 'string' || text.trim() === '' || text.length > PREVIEW_MAX) return null
  const speed = rate === undefined ? 1 : rate
  if (typeof speed !== 'number' || !(speed >= 0.5 && speed <= 1)) return null
  return { action, provider: provider as ProviderId, voice, lang, text: text.trim(), rate: speed }
}

/** Characters as the provider bills them. Azure is said to count a CJK character as 2 (step 0 checks it): counted so, the limit errs on the safe side. */
export function billedChars(provider: ProviderId, text: string): number {
  if (provider === 'elevenlabs') return [...text].length
  return [...text].reduce((n, c) => n + (/\p{Script=Han}/u.test(c) ? 2 : 1), 0)
}

/** Only Azure readings count against the monthly limit set here: ElevenLabs is capped by the plan bought there. */
export const countsAgainstLimit = (provider: ProviderId): boolean => provider === 'azure'

/** The only host the key is sent to, for each provider. */
export function providerHost(settings: ProviderSettings): string {
  if (settings.provider === 'elevenlabs') return 'api.elevenlabs.io'
  if (!/^[a-z0-9]+$/.test(settings.azure_region)) throw new Error('bad region')
  return `${settings.azure_region}.tts.speech.microsoft.com`
}

export type HttpRequest = { url: string; init: { method: string; headers: Record<string, string>; body?: string } }

export function voicesRequest(settings: ProviderSettings, key: string): HttpRequest {
  const host = providerHost(settings)
  return settings.provider === 'azure'
    ? { url: `https://${host}/cognitiveservices/voices/list`, init: { method: 'GET', headers: { 'Ocp-Apim-Subscription-Key': key } } }
    : { url: `https://${host}/v1/voices`, init: { method: 'GET', headers: { 'xi-api-key': key } } }
}

/**
 * What the app needs an ElevenLabs key to do, each tried on its own: listing voices and models,
 * reading (one character, the cheapest call that needs that permission) and the account's plan.
 */
export const ELEVENLABS_CHECKS = ['voices', 'models', 'speech', 'plan'] as const
export type ElevenLabsCheck = (typeof ELEVENLABS_CHECKS)[number]
export type CheckResult = { check: ElevenLabsCheck; ok: boolean; failure?: Failure }
export type Plan = { tier: string; used: number; limit: number }

export function elevenLabsCheckRequest(check: ElevenLabsCheck, key: string, model: string): HttpRequest {
  const get = (path: string) => ({ url: `https://api.elevenlabs.io${path}`, init: { method: 'GET', headers: { 'xi-api-key': key } } })
  if (check === 'voices') return get('/v1/voices')
  if (check === 'models') return get('/v1/models')
  if (check === 'plan') return get('/v1/user/subscription')
  // A premade voice every account has (Rachel): only the permission is tested, not a voice choice
  return {
    url: 'https://api.elevenlabs.io/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM?output_format=mp3_22050_32',
    init: { method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' }, body: JSON.stringify({ text: '好', model_id: model }) },
  }
}

export function parsePlan(reply: unknown): Plan | null {
  const r = reply as { tier?: unknown; character_count?: unknown; character_limit?: unknown } | null
  if (typeof r?.tier !== 'string' || typeof r.character_count !== 'number' || typeof r.character_limit !== 'number') return null
  return { tier: r.tier, used: r.character_count, limit: r.character_limit }
}

export function modelsRequest(key: string): HttpRequest {
  return { url: 'https://api.elevenlabs.io/v1/models', init: { method: 'GET', headers: { 'xi-api-key': key } } }
}

/** ElevenLabs' text-to-speech models, those reading Chinese and Vietnamese first. */
export function parseModels(reply: unknown): Model[] {
  if (!Array.isArray(reply)) return []
  const models = reply.flatMap((m: Record<string, unknown>) => {
    if (typeof m.model_id !== 'string' || !/^[a-z0-9_]+$/.test(m.model_id) || m.can_do_text_to_speech === false) return []
    const langs = Array.isArray(m.languages) ? m.languages.map((l: Record<string, unknown>) => String(l?.language_id ?? '').toLowerCase()) : []
    return [{ id: m.model_id, name: typeof m.name === 'string' ? m.name : m.model_id, zh: langs.some((l) => l === 'zh' || l.startsWith('cmn') || l.startsWith('zh-')), vi: langs.includes('vi') }]
  })
  const rank = (m: Model) => Number(m.zh) + Number(m.vi)
  return models.toSorted((a, b) => rank(b) - rank(a))
}

const gender = (raw: unknown): Voice['gender'] => {
  const g = String(raw ?? '').toLowerCase()
  return g === 'female' ? 'female' : g === 'male' ? 'male' : 'neutral'
}

/** The provider's voices that can read Chinese, Vietnamese or Korean; ElevenLabs voices read any language. */
export function parseVoices(provider: ProviderId, reply: unknown): Voice[] {
  if (provider === 'azure') {
    if (!Array.isArray(reply)) return []
    return reply.flatMap((v: Record<string, unknown>) => {
      const lang = v.Locale === 'zh-CN' ? 'zh' : v.Locale === 'vi-VN' ? 'vi' : v.Locale === 'ko-KR' ? 'ko' : null
      if (!lang || typeof v.ShortName !== 'string') return []
      return [{ id: v.ShortName, name: String(v.LocalName ?? v.DisplayName ?? v.ShortName), gender: gender(v.Gender), lang } satisfies Voice]
    })
  }
  const list = (reply as { voices?: unknown } | null)?.voices
  if (!Array.isArray(list)) return []
  return list.flatMap((v: Record<string, unknown>) =>
    typeof v.voice_id === 'string' && typeof v.name === 'string'
      ? [{ id: v.voice_id, name: v.name, gender: gender((v.labels as Record<string, unknown> | undefined)?.gender), lang: 'any' as const }]
      : [],
  )
}

const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** An mp3 of `text` read by `voice` at `rate` (1 = normal). */
export function synthesizeRequest(settings: ProviderSettings, key: string, voice: string, lang: 'zh' | 'vi' | 'ko', text: string, rate: number): HttpRequest {
  const host = providerHost(settings)
  if (settings.provider === 'azure') {
    const locale = { zh: 'zh-CN', vi: 'vi-VN', ko: 'ko-KR' }[lang]
    const inner = rate === 1 ? escapeXml(text) : `<prosody rate="${Math.round((rate - 1) * 100)}%">${escapeXml(text)}</prosody>`
    return {
      url: `https://${host}/cognitiveservices/v1`,
      init: {
        method: 'POST',
        headers: { 'Ocp-Apim-Subscription-Key': key, 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3', 'User-Agent': 'vividhanzi' },
        body: `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${locale}"><voice name="${escapeXml(voice)}">${inner}</voice></speak>`,
      },
    }
  }
  return {
    url: `https://${host}/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_64`,
    init: {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: settings.elevenlabs_model, ...(rate !== 1 && { voice_settings: { speed: Math.max(0.7, rate) } }) }),
    },
  }
}

/**
 * The request that makes a clip's file. ElevenLabs is asked for its character timings too
 * (`with-timestamps`, JSON with the audio in base64); Azure's plain call has none.
 */
export function generateRequest(settings: ProviderSettings, key: string, voice: string, clip: Clip, rate: number): HttpRequest {
  // A fixed reading is what is read; the file keeps the text's name
  const plain = synthesizeRequest(settings, key, voice, clip.lang, clip.say ?? clip.text, rate)
  if (settings.provider !== 'elevenlabs') return plain
  const path = `/text-to-speech/${encodeURIComponent(voice)}`
  return { url: plain.url.replace(`${path}?`, `${path}/with-timestamps?`), init: { ...plain.init, headers: { ...plain.init.headers, Accept: 'application/json' } } }
}

/** The mp3 and the timings out of a reply: ElevenLabs' JSON, or Azure's bytes. Null when unusable. */
export function readGenerated(provider: ProviderId, reply: { json?: unknown; bytes?: Uint8Array }): { mp3: Uint8Array; timings: ClipTimings } | null {
  if (provider !== 'elevenlabs') return reply.bytes && reply.bytes.length > 0 ? { mp3: reply.bytes, timings: { v: 1, chars: null, startMs: null } } : null
  const body = reply.json as { audio_base64?: unknown; alignment?: { characters?: unknown; character_start_times_seconds?: unknown } } | null
  if (typeof body?.audio_base64 !== 'string' || body.audio_base64 === '') return null
  const mp3 = Uint8Array.from(atob(body.audio_base64), (c) => c.charCodeAt(0))
  const chars = body.alignment?.characters
  const starts = body.alignment?.character_start_times_seconds
  const aligned = Array.isArray(chars) && Array.isArray(starts) && chars.length === starts.length && chars.every((c) => typeof c === 'string') && starts.every((s) => typeof s === 'number')
  return { mp3, timings: aligned ? { v: 1, chars: chars as string[], startMs: (starts as number[]).map((s) => Math.round(s * 1000)) } : { v: 1, chars: null, startMs: null } }
}

export type Failure = 'bad_key' | 'missing_permission' | 'free_tier_blocked' | 'quota_exceeded' | 'provider_limit' | 'provider_error'

/**
 * What a failed provider call means for the admin. ElevenLabs says why in `detail.status`: only that
 * code is read, never the rest of the body (it may echo the text).
 */
export function failureOf(status: number, body?: unknown): Failure {
  const detail = (body as { detail?: { status?: unknown } } | null)?.detail?.status
  if (detail === 'missing_permissions' || detail === 'needs_authorization') return 'missing_permission'
  if (detail === 'detected_unusual_activity') return 'free_tier_blocked'
  if (detail === 'quota_exceeded') return 'quota_exceeded'
  if (status === 401 || status === 403) return 'bad_key'
  if (status === 429) return 'provider_limit'
  return 'provider_error'
}
