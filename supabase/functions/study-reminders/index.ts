// Supabase Edge Function (Deno). Called every hour by pg_cron (docs/REMINDERS.md): wakes the devices whose
// reminder is due. It knows no names and sends no text; the device writes the reminder itself.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { sameSecret, sendAll } from './push.ts'

const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const BATCH = 500
/** An hour's reminders are sent in one call; past this, the rest is late rather than the call cut off. */
const MOST_BATCHES = 10

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return respond(405, { error: 'method_not_allowed' })
  // verify_jwt is off for this function: only the schedule knows the secret
  if (!(await sameSecret(request.headers.get('x-reminder-secret'), Deno.env.get('REMINDER_SECRET')))) return respond(401, { error: 'unauthorized' })

  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
  const subject = Deno.env.get('VAPID_SUBJECT')
  if (!publicKey || !privateKey || !subject) return respond(500, { error: 'missing_keys' })

  const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })
  const total = { sent: 0, failed: 0, removed: 0 }
  for (let batch = 0; batch < MOST_BATCHES; batch++) {
    // Claimed and marked as sent at once: a second call, or a retry, reminds nobody twice
    const { data, error } = await admin.rpc('claim_study_reminders', { p_limit: BATCH })
    if (error) return respond(500, { error: 'server_error', ...total })
    const endpoints = (data as { endpoint: string }[]).map(({ endpoint }) => endpoint)
    const { sent, failed, gone } = await sendAll(endpoints, { publicKey, privateKey, subject })
    for (const endpoint of gone) await admin.rpc('delete_study_reminder', { p_endpoint: endpoint })
    total.sent += sent
    total.failed += failed
    total.removed += gone.length
    if (endpoints.length < BATCH) break
  }
  return respond(200, total)
})
