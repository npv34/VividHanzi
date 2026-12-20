import type { SupabaseClient } from '@supabase/supabase-js'
import type { CheckResult, Model, Plan, ProviderId, Voice } from '../../../supabase/functions/tts/providers.ts'
import { toAdminApiError } from '../lib/apiError.ts'

export type { CheckResult, Model, Plan, ProviderId, Voice }

/** The tts_settings row the admin edits. */
export type TtsSettings = {
  enabled: boolean
  provider: ProviderId
  azure_region: string
  elevenlabs_model: string
  voice_zh: string | null
  voice_dialogue_female: string | null
  voice_dialogue_male: string | null
  voice_vi: string | null
  voice_ko: string | null
  voice_ko_dialogue_female: string | null
  voice_ko_dialogue_male: string | null
  slow_rate: number
  monthly_char_limit: number
}
export type KeyStatus = { provider: ProviderId; last4: string; updated_at: string }
export type TtsErrorCode = 'no_key' | 'no_voice' | 'bad_key' | 'missing_permission' | 'free_tier_blocked' | 'quota_exceeded' | 'provider_limit' | 'monthly_limit' | 'provider_error' | 'network'

const COLUMNS = 'enabled, provider, azure_region, elevenlabs_model, voice_zh, voice_dialogue_female, voice_dialogue_male, voice_vi, voice_ko, voice_ko_dialogue_female, voice_ko_dialogue_male, slow_rate, monthly_char_limit'

export async function getTtsSettings(client: SupabaseClient): Promise<TtsSettings> {
  const { data, error } = await client.from('tts_settings').select(COLUMNS).single()
  if (error) throw toAdminApiError(error)
  return { ...(data as TtsSettings), slow_rate: Number((data as TtsSettings).slow_rate) }
}

export async function saveTtsSettings(client: SupabaseClient, settings: Partial<TtsSettings>): Promise<void> {
  const { error } = await client.from('tts_settings').update(settings).eq('id', true)
  if (error) throw toAdminApiError(error)
}

export async function getKeyStatus(client: SupabaseClient): Promise<KeyStatus[]> {
  const { data, error } = await client.rpc('tts_key_status')
  if (error) throw toAdminApiError(error)
  return (data as KeyStatus[] | null) ?? []
}

/** `null` removes the key. */
export async function setTtsKey(client: SupabaseClient, provider: ProviderId, key: string | null): Promise<void> {
  const { error } = await client.rpc('set_tts_key', { p_provider: provider, p_key: key })
  if (error) throw toAdminApiError(error)
}

/** Characters sent to the provider this month (Vietnam time), as it bills them. */
export async function getMonthUsage(client: SupabaseClient, now = new Date()): Promise<number> {
  const local = new Date(now.getTime() + 7 * 3600_000)
  const month = `${local.toISOString().slice(0, 7)}-01`
  const { data, error } = await client.from('tts_usage').select('chars').eq('month', month).maybeSingle()
  if (error) throw toAdminApiError(error)
  return (data as { chars?: number } | null)?.chars ?? 0
}

export class TtsError extends Error {
  code: TtsErrorCode
  constructor(code: TtsErrorCode) {
    super(code)
    this.name = 'TtsError'
    this.code = code
  }
}

const CODES: readonly string[] = ['no_key', 'bad_key', 'missing_permission', 'free_tier_blocked', 'quota_exceeded', 'provider_limit', 'monthly_limit', 'provider_error']

async function invokeTts(client: SupabaseClient, body: Record<string, unknown>): Promise<unknown> {
  let result: { data: unknown; error: unknown }
  try {
    result = await client.functions.invoke('tts', { body })
  } catch {
    throw new TtsError('network')
  }
  if (!result.error) return result.data
  const context = (result.error as { context?: unknown }).context
  if (!(context instanceof Response)) throw new TtsError('network')
  const code = await context.json().then((b: { error?: unknown }) => b?.error, () => undefined)
  throw new TtsError(typeof code === 'string' && CODES.includes(code) ? (code as TtsErrorCode) : 'provider_error')
}

/** Also the key check: it fails with bad_key when the provider refuses the key. */
export async function listVoices(client: SupabaseClient, provider: ProviderId): Promise<Voice[]> {
  const data = await invokeTts(client, { action: 'voices', provider })
  const voices = (data as { voices?: unknown } | null)?.voices
  return Array.isArray(voices) ? (voices as Voice[]) : []
}

/** Each permission the app needs from an ElevenLabs key, tried on its own, and the account's plan. */
export async function checkElevenLabs(client: SupabaseClient): Promise<{ results: CheckResult[]; plan: Plan | null }> {
  const data = (await invokeTts(client, { action: 'check', provider: 'elevenlabs' })) as { results?: unknown; plan?: unknown } | null
  return { results: Array.isArray(data?.results) ? (data.results as CheckResult[]) : [], plan: (data?.plan as Plan | null) ?? null }
}

export type Override = { lang: 'zh' | 'vi' | 'ko'; text: string; say: string }

export async function listOverrides(client: SupabaseClient): Promise<Override[]> {
  const { data, error } = await client.from('tts_overrides').select('lang, text, say')
  if (error) throw toAdminApiError(error)
  return (data as Override[] | null) ?? []
}

export async function saveOverride(client: SupabaseClient, override: Override): Promise<void> {
  const { error } = await client.from('tts_overrides').upsert({ ...override, updated_at: new Date().toISOString() })
  if (error) throw toAdminApiError(error)
}

export async function deleteOverride(client: SupabaseClient, lang: 'zh' | 'vi' | 'ko', text: string): Promise<void> {
  const { error } = await client.from('tts_overrides').delete().eq('lang', lang).eq('text', text)
  if (error) throw toAdminApiError(error)
}

/** ElevenLabs' text-to-speech models, those reading Chinese and Vietnamese first. */
export async function listModels(client: SupabaseClient): Promise<Model[]> {
  const data = await invokeTts(client, { action: 'models', provider: 'elevenlabs' })
  const models = (data as { models?: unknown } | null)?.models
  return Array.isArray(models) ? (models as Model[]) : []
}

/** An object URL of the preview's mp3; the caller revokes it. */
export async function previewVoice(client: SupabaseClient, request: { provider: ProviderId; voice: string; lang: 'zh' | 'vi' | 'ko'; text: string; rate?: number }): Promise<string> {
  const data = (await invokeTts(client, { action: 'preview', ...request })) as { audio?: unknown } | null
  if (typeof data?.audio !== 'string') throw new TtsError('provider_error')
  const bytes = Uint8Array.from(atob(data.audio), (c) => c.charCodeAt(0))
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }))
}
