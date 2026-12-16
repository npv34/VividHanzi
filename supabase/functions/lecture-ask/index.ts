// Supabase Edge Function (Deno). Answers a learner's question about the lecture block on
// screen through the active AI provider. Never writes ai_usage, never stores or logs the text.
// verify_jwt is off so that a guest's peek gets through: asking verifies the user below.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { createProviderCaller, loadActiveProvider } from '../_shared/aiProvider.ts'
import { readJsonBody } from '../_shared/readBody.ts'
import { APP_DAILY, USER_DAILY, buildAskRequest, dayOf, parseAskReply, parseAskRequest, remainingToday } from './ask.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const respond = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return respond(405, { error: 'method_not_allowed' })

  const read = await readJsonBody(request)
  if ('tooLarge' in read) return respond(413, { error: 'too_large' })
  const { body } = read
  const peek = (body as { peek?: unknown } | null)?.peek === true

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  })
  const { data: settings, error: settingsError } = await admin.from('ai_settings').select('lecture_ask').maybeSingle()
  if (settingsError) return respond(500, { error: 'server_error' })
  const enabled = settings?.lecture_ask === true
  if (!enabled && !peek) return respond(409, { error: 'disabled' })

  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: request.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  })
  const { data: userData } = await caller.auth.getUser()
  const userId = userData.user?.id // only the verified token decides whose quota this is
  const day = dayOf(new Date()) // kept for the refund: midnight may pass during the call

  if (peek) {
    if (!userId) return respond(200, { enabled })
    // At most APP_DAILY rows have a count above 0, so the API's row limit cannot cut the total short.
    const { data: usage, error: usageError } = await admin.from('lecture_ask_usage').select('user_id, count').eq('day', day).gt('count', 0)
    if (usageError) return respond(500, { error: 'server_error' })
    return respond(200, { enabled, remaining: remainingToday(usage, userId) })
  }

  if (!userId) return respond(401, { error: 'unauthorized' })
  const parsed = parseAskRequest(body)
  if (!parsed.ok) return respond(400, { error: 'bad_request' })

  const loaded = await loadActiveProvider(admin, (name) => Deno.env.get(name))
  if ('error' in loaded) return respond(loaded.error === 'no_provider' || loaded.error === 'provider_not_allowed' ? 409 : 500, { error: loaded.error })

  // Taken before the call, so parallel questions cannot pass the limits.
  const { data: remaining, error: takeError } = await admin.rpc('take_lecture_ask', { p_user: userId, p_day: day, p_user_limit: USER_DAILY, p_app_limit: APP_DAILY })
  if (takeError || typeof remaining !== 'number') return respond(500, { error: 'server_error' })
  if (remaining < 0) return respond(429, { error: remaining === -1 ? 'daily_limit' : 'app_limit' })

  const outcome = await createProviderCaller(loaded.provider, loaded.key, 'lecture_ask')(
    (jsonMode) => buildAskRequest(parsed.request, loaded.provider.model, { jsonMode }),
    parseAskReply,
  )
  if ('result' in outcome) return respond(200, { answer: outcome.result.answer, remaining })
  // A timeout or an unusable reply may still have been billed, so it keeps the charge.
  if (outcome.failure === 'http' || outcome.failure === 'fetch') {
    const { error: refundError } = await admin.rpc('refund_lecture_ask', { p_user: userId, p_day: day })
    if (refundError) console.error('refund_lecture_ask failed', refundError.code)
  }
  return respond(502, { error: 'provider_error' })
})
