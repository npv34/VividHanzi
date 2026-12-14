// Supabase Edge Function (Deno). Lets an admin ban or unban an account.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { BAN_DURATION, UNBAN_DURATION, banRefusal, parseAdminUsersRequest } from './request.ts'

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

  const authorization = request.headers.get('Authorization') ?? ''
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })

  const { data: isAdmin, error: adminError } = await caller.rpc('is_admin')
  if (adminError || isAdmin !== true) return respond(403, { error: 'forbidden' })
  const { data: userData } = await caller.auth.getUser()
  const callerId = userData.user?.id
  if (!callerId) return respond(403, { error: 'forbidden' })

  let body: unknown = null
  try {
    body = await request.json()
  } catch {
    // leave null: rejected as bad_request below
  }
  const parsed = parseAdminUsersRequest(body, callerId)
  if (!parsed.ok) return respond(parsed.status, { error: parsed.error })

  // The service role key exists only here, inside the function.
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  })
  if (parsed.action === 'ban') {
    const { data: target, error: roleError } = await admin.from('profiles').select('role').eq('id', parsed.userId).maybeSingle()
    if (roleError) return respond(500, { error: 'server_error' })
    const refusal = banRefusal(parsed.action, target?.role)
    if (refusal) return respond(refusal.status, { error: refusal.error })
  }
  const { error } = await admin.auth.admin.updateUserById(parsed.userId, {
    ban_duration: parsed.action === 'ban' ? BAN_DURATION : UNBAN_DURATION,
  })
  if (error) return respond(500, { error: 'update_failed' })
  return respond(200, { ok: true })
})
