// Supabase Edge Function (Deno). The admin's speech settings page: the provider's voices
// (also the key check) and a short preview. Generation comes in the next step.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { readJsonBody } from '../_shared/readBody.ts'
import { clipKey, clipRate, voiceFor, type Clip, type VoiceSettings } from './clipKey.ts'
import { billedChars, countsAgainstLimit, ELEVENLABS_CHECKS, elevenLabsCheckRequest, failureOf, generateRequest, readGenerated, type ProviderSettings, modelsRequest, parseModels, parsePlan, type CheckResult, type Failure, type Plan, parseTtsRequest, parseVoices, synthesizeRequest, voicesRequest, type HttpRequest } from './providers.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const respond = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

/** A redirect must not carry the key to another host. Status only in the logs: the body may echo the text. */
async function call(request: HttpRequest, label: string): Promise<Response | { failure: Failure }> {
  try {
    const res = await fetch(request.url, { ...request.init, redirect: 'error', signal: AbortSignal.timeout(30_000) })
    if (res.ok) return res
    const failure = failureOf(res.status, await res.json().catch(() => null))
    console.error('tts provider error', label, res.status, failure)
    return { failure }
  } catch (e) {
    console.error('tts provider fetch failed', label, (e as Error)?.name)
    return { failure: 'provider_error' }
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

type Admin = ReturnType<typeof createClient>
type Settings = VoiceSettings & ProviderSettings

/**
 * Makes the files of the clips that have none, with the saved provider and voices. The name of
 * each file is worked out here from the settings, never taken from the caller. Stops at the first
 * failure that would fail the rest too (key, limit, plan).
 */
async function generate(admin: Admin, url: string, settings: Settings, clips: Clip[]): Promise<Response> {
  const { data: key, error: keyError } = await admin.rpc('tts_key', { p_provider: settings.provider })
  if (keyError) return respond(500, { error: 'server_error' })
  if (typeof key !== 'string' || key === '') return respond(409, { error: 'no_key' })
  const bucket = admin.storage.from('tts-audio')
  let made = 0
  let skipped = 0
  for (const clip of clips) {
    const name = await clipKey(settings, clip)
    const voice = voiceFor(settings, clip.role, clip.lang)
    if (!name || !voice) return respond(409, { error: 'no_voice', role: clip.role, made, skipped })
    const head = await fetch(`${url}/storage/v1/object/public/tts-audio/${name}.mp3`, { method: 'HEAD' }).catch(() => null)
    if (head?.ok) {
      skipped++
      continue
    }
    const counted = countsAgainstLimit(settings.provider)
    const chars = billedChars(settings.provider, clip.say ?? clip.text)
    if (counted) {
      const { data: used, error: reserveError } = await admin.rpc('reserve_tts_chars', { p_chars: chars })
      if (reserveError) return respond(500, { error: 'server_error', made, skipped })
      if (used === null) return respond(429, { error: 'monthly_limit', made, skipped })
    }
    const res = await call(generateRequest(settings, key, voice, clip, clipRate(settings, clip)), 'generate')
    const out = res instanceof Response
      ? readGenerated(settings.provider, settings.provider === 'elevenlabs' ? { json: await res.json().catch(() => null) } : { bytes: new Uint8Array(await res.arrayBuffer()) })
      : null
    if (!out) {
      if (counted) await admin.rpc('release_tts_chars', { p_chars: chars })
      return respond(502, { error: res instanceof Response ? 'provider_error' : res.failure, made, skipped })
    }
    const timings = new Blob([JSON.stringify(out.timings)], { type: 'application/json' })
    const saved = await bucket.upload(`${name}.json`, timings, { contentType: 'application/json', upsert: true })
    // The mp3 last: a clip counts as made once its audio is there
    const audio = saved.error ? saved : await bucket.upload(`${name}.mp3`, out.mp3, { contentType: 'audio/mpeg', upsert: true })
    if (audio.error) return respond(500, { error: 'server_error', made, skipped })
    made++
  }
  return respond(200, { made, skipped })
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return respond(405, { error: 'method_not_allowed' })

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: request.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  })
  const { data: isAdmin, error: adminError } = await caller.rpc('is_admin')
  if (adminError || isAdmin !== true) return respond(403, { error: 'forbidden' })

  const read = await readJsonBody(request)
  if ('tooLarge' in read) return respond(413, { error: 'too_large' })
  const parsed = parseTtsRequest(read.body)
  if (!parsed) return respond(400, { error: 'bad_request' })

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })
  const { data: settings, error: settingsError } = await admin
    .from('tts_settings')
    .select('provider, azure_region, elevenlabs_model, voice_zh, voice_dialogue_female, voice_dialogue_male, voice_vi, voice_ko, voice_ko_dialogue_female, voice_ko_dialogue_male, slow_rate')
    .maybeSingle()
  if (settingsError || !settings) return respond(500, { error: 'server_error' })
  if (parsed.action === 'generate') return generate(admin, url, settings as Settings, parsed.clips)
  const { data: key, error: keyError } = await admin.rpc('tts_key', { p_provider: parsed.provider })
  if (keyError) return respond(500, { error: 'server_error' })
  if (typeof key !== 'string' || key === '') return respond(409, { error: 'no_key' })
  // The provider asked about, with the saved region and model
  const target = { ...settings, provider: parsed.provider }

  if (parsed.action === 'check') {
    const results: CheckResult[] = []
    let plan: Plan | null = null
    for (const check of ELEVENLABS_CHECKS) {
      const res = await call(elevenLabsCheckRequest(check, key, settings.elevenlabs_model), `check ${check}`)
      if (!(res instanceof Response)) {
        results.push({ check, ok: false, failure: res.failure })
        continue
      }
      if (check === 'plan') plan = parsePlan(await res.json().catch(() => null))
      else await res.body?.cancel()
      results.push({ check, ok: true })
    }
    return respond(200, { results, plan })
  }

  if (parsed.action === 'models') {
    const res = await call(modelsRequest(key), 'models')
    if (!(res instanceof Response)) return respond(502, { error: res.failure })
    return respond(200, { models: parseModels(await res.json().catch(() => null)) })
  }

  if (parsed.action === 'voices') {
    const res = await call(voicesRequest(target, key), 'voices')
    if (!(res instanceof Response)) return respond(502, { error: res.failure })
    return respond(200, { voices: parseVoices(parsed.provider, await res.json().catch(() => null)) })
  }

  // Preview: on Azure, counted against the month like any reading, given back if it fails.
  // ElevenLabs is capped by the plan bought there (quota_exceeded), so it has no limit here.
  const counted = countsAgainstLimit(parsed.provider)
  const chars = billedChars(parsed.provider, parsed.text)
  if (counted) {
    const { data: used, error: reserveError } = await admin.rpc('reserve_tts_chars', { p_chars: chars })
    if (reserveError) return respond(500, { error: 'server_error' })
    if (used === null) return respond(429, { error: 'monthly_limit' })
  }
  const res = await call(synthesizeRequest(target, key, parsed.voice, parsed.lang, parsed.text, parsed.rate), 'preview')
  if (!(res instanceof Response)) {
    if (counted) await admin.rpc('release_tts_chars', { p_chars: chars })
    return respond(502, { error: res.failure })
  }
  return respond(200, { audio: toBase64(new Uint8Array(await res.arrayBuffer())), type: 'audio/mpeg' })
})
