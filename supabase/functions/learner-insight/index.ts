// Supabase Edge Function (Deno). Writes a learner's weekly study note through the
// active AI provider, at most one per learner per week. Never writes ai_usage.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { createProviderCaller, loadActiveProvider } from '../_shared/aiProvider.ts'
import { readJsonBody } from '../_shared/readBody.ts'
import { buildInsightRequest, isOverWeeklyLimit, isPeekRequest, parseInsightReply, parseInsightSummary, studiedOf, weekOf } from './insight.ts'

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

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: request.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  })
  const { data: userData } = await caller.auth.getUser()
  const userId = userData.user?.id // only the verified token decides whose note this is
  if (!userId) return respond(401, { error: 'unauthorized' })

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  })

  const { data: settings, error: settingsError } = await admin.from('ai_settings').select('learner_insights').maybeSingle()
  if (settingsError) return respond(500, { error: 'server_error' })
  if (settings?.learner_insights !== true) return respond(409, { error: 'disabled' })

  const read = await readJsonBody(request)
  if ('tooLarge' in read) return respond(413, { error: 'too_large' })
  const { body } = read
  // One note per week and per language studied; an older app sends none and means Chinese
  const studied = studiedOf(body)
  const week = weekOf(new Date())
  const readRow = () => admin.from('learner_insights').select('text, actions, week, studied').eq('user_id', userId).eq('week', week).eq('studied', studied).maybeSingle()
  const { data: existing, error: existingError } = await readRow()
  if (existingError) return respond(500, { error: 'server_error' })
  if (existing) return respond(200, existing)
  if (isPeekRequest(body)) return respond(200, { none: true })
  const parsed = parseInsightSummary(body)
  if (!parsed.ok) return respond(400, { error: 'bad_request' })
  const { summary } = parsed

  const loaded = await loadActiveProvider(admin, (name) => Deno.env.get(name))
  if ('error' in loaded) return respond(loaded.error === 'no_provider' || loaded.error === 'provider_not_allowed' ? 409 : 500, { error: loaded.error })
  // Counted before the call, failures included; the increment is atomic so parallel calls cannot pass the cap.
  const { data: attempts, error: attemptError } = await admin.rpc('record_insight_attempt', { p_user: userId, p_week: week })
  if (attemptError || typeof attempts !== 'number') return respond(500, { error: 'server_error' })
  if (isOverWeeklyLimit(attempts)) return respond(429, { error: 'weekly_limit' })
  const outcome = await createProviderCaller(loaded.provider, loaded.key, 'learner_insight')(
    (jsonMode) => buildInsightRequest(summary, loaded.provider.model, { jsonMode }),
    (reply) => parseInsightReply(reply, summary.actions),
  )
  if (!('result' in outcome)) return respond(502, { error: 'provider_error' })

  // Two calls at once (two tabs): the first insert wins and both return the stored row.
  const { error: insertError } = await admin
    .from('learner_insights')
    .upsert({ user_id: userId, week, studied, ...outcome.result }, { onConflict: 'user_id,week,studied', ignoreDuplicates: true })
  if (insertError) return respond(500, { error: 'server_error' })
  const { data: stored, error: storedError } = await readRow()
  if (storedError || !stored) return respond(500, { error: 'server_error' })
  return respond(200, stored)
})
