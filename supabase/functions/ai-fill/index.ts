// Supabase Edge Function (Deno). Fills Vietnamese meanings through an
// OpenAI-compatible provider chosen by an admin. Keys live in function secrets.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { parseAiFillRequest } from './request.ts'
import { buildChatRequest, parseChatReply, splitForProvider } from './provider.ts'
import { createProviderCaller, loadActiveProvider, type ProviderOutcome } from '../_shared/aiProvider.ts'
import { buildLessonRequest, buildOutlineRequest, parseCourseLessonRequest, parseCourseOutlineRequest, parseLessonReply, parseOutlineReply } from './courseImport.ts'
import { buildGrammarNoteRequest, buildPinyinRequest, buildQuestionsRequest, parseGrammarNoteReply, parseGrammarNoteRequest, parsePinyinReply, parsePinyinRequest, parseQuestionsReply, parseQuestionsRequest } from './reviewFixes.ts'
import { buildReviseRequest, parseReviseReply, parseReviseRequest } from './revise.ts'
import { buildLectureRequest, LECTURE_TIMEOUT_MS, parseLectureReply, parseLectureRequest } from './lecture.ts'
import { buildContentReviewRequest, parseContentReviewRequest, parseReviewReply } from './contentReview.ts'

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

  const { data: allowed, error: roleError } = await caller.rpc('is_teacher_or_admin')
  if (roleError || allowed !== true) return respond(403, { error: 'forbidden' })
  const { data: userData } = await caller.auth.getUser()
  const userId = userData.user?.id // only the verified token decides who is billed
  if (!userId) return respond(403, { error: 'forbidden' })

  let body: unknown = null
  try {
    body = await request.json()
  } catch {
    // leave null: rejected as bad_request below
  }
  const bodyKind = (body as { kind?: unknown } | null)?.kind
  const parsed =
    bodyKind === 'course_outline' ? parseCourseOutlineRequest(body)
    : bodyKind === 'course_lesson' ? parseCourseLessonRequest(body)
    : bodyKind === 'pinyin' ? parsePinyinRequest(body)
    : bodyKind === 'grammar_note' ? parseGrammarNoteRequest(body)
    : bodyKind === 'questions' ? parseQuestionsRequest(body)
    : bodyKind === 'content_review' ? parseContentReviewRequest(body)
    : bodyKind === 'course_revise' ? parseReviseRequest(body)
    : bodyKind === 'course_lecture' ? parseLectureRequest(body)
    : parseAiFillRequest(body)
  if (!parsed.ok) return respond(parsed.status, { error: parsed.error })
  const requestKind = parsed.kind

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  })

  // The admin sets the limit on the AI page (ai_settings). Fallback if that row can't be read:
  // AI_DAILY_LIMIT, where unset -> 50; empty -> 0 (blocks); non-numeric or negative -> 50.
  const { data: settings } = await admin.from('ai_settings').select('daily_limit').maybeSingle()
  const configured = typeof settings?.daily_limit === 'number' ? settings.daily_limit : Number(Deno.env.get('AI_DAILY_LIMIT') ?? 50)
  const limit = Number.isFinite(configured) && configured >= 0 ? configured : 50

  // Reserve the call first so parallel requests cannot all pass a read-then-record check.
  const { data: used, error: usedError } = await admin.rpc('record_ai_call', { p_user: userId, p_kind: requestKind })
  if (usedError) return respond(500, { error: 'server_error' })
  const refundAndRespond = async (status: number, error: string) => {
    const { error: refundError } = await admin.rpc('refund_ai_call', { p_user: userId, p_kind: requestKind })
    if (refundError) console.error('refund_ai_call failed', refundError.code)
    return respond(status, { error })
  }
  if (Number(used) > limit) return refundAndRespond(429, 'daily_limit')

  const loaded = await loadActiveProvider(admin, (name) => Deno.env.get(name))
  if ('error' in loaded) return refundAndRespond(loaded.error === 'no_provider' || loaded.error === 'provider_not_allowed' ? 409 : 500, loaded.error)
  const { provider } = loaded
  const callWithRetry = createProviderCaller(provider, loaded.key, requestKind, requestKind === 'course_lecture' || requestKind === 'content_review' ? LECTURE_TIMEOUT_MS : undefined)
  // A timeout or an unusable reply may still have been billed, so it keeps the charge.
  const failWith = (failure: Extract<ProviderOutcome<unknown>, { failure: string }> | null) => {
    const charged = failure?.failure === 'timeout' || failure?.failure === 'unparseable'
    return charged ? respond(502, { error: 'provider_error' }) : refundAndRespond(502, 'provider_error')
  }

  if (parsed.kind === 'course_outline') {
    const { digest, pageCount, language } = parsed
    const outcome = await callWithRetry(
      (jsonMode) => buildOutlineRequest(digest, pageCount, provider.model, { jsonMode }, language),
      (reply) => parseOutlineReply(reply, pageCount),
    )
    return 'result' in outcome ? respond(200, { outline: outcome.result }) : failWith(outcome)
  }

  if (parsed.kind === 'course_lesson') {
    const lessonRequest = parsed
    const allowedSlugs = new Set(lessonRequest.grammar.map((g) => g.slug))
    const outcome = await callWithRetry(
      (jsonMode) => buildLessonRequest(lessonRequest, provider.model, { jsonMode }),
      (reply) => parseLessonReply(reply, allowedSlugs, lessonRequest.language),
    )
    return 'result' in outcome ? respond(200, { lesson: outcome.result }) : failWith(outcome)
  }

  if (parsed.kind === 'pinyin') {
    const asked = new Map(parsed.items.map((i) => [i.id, i.zh]))
    const askedItems = parsed.items
    const outcome = await callWithRetry(
      (jsonMode) => buildPinyinRequest(askedItems, provider.model, { jsonMode }),
      (reply) => parsePinyinReply(reply, asked),
    )
    return 'result' in outcome ? respond(200, { items: outcome.result }) : failWith(outcome)
  }

  if (parsed.kind === 'grammar_note') {
    const noteRequest = parsed
    const outcome = await callWithRetry(
      (jsonMode) => buildGrammarNoteRequest(noteRequest, provider.model, { jsonMode }),
      parseGrammarNoteReply,
    )
    return 'result' in outcome ? respond(200, { note: outcome.result }) : failWith(outcome)
  }

  if (parsed.kind === 'course_revise') {
    const revise = parsed
    const asked = new Map(revise.fields.map((f) => [f.id, f.value]))
    const outcome = await callWithRetry(
      (jsonMode) => buildReviseRequest(revise, provider.model, { jsonMode }),
      (reply) => parseReviseReply(reply, asked, revise.note.length),
    )
    return 'result' in outcome ? respond(200, outcome.result) : failWith(outcome)
  }

  if (parsed.kind === 'content_review') {
    const units = parsed.units
    const askedIds = new Set(units.map((u) => u.id))
    const outcome = await callWithRetry(
      (jsonMode) => buildContentReviewRequest(units, provider.model, { jsonMode }),
      (reply) => parseReviewReply(reply, askedIds),
    )
    return 'result' in outcome ? respond(200, { results: outcome.result }) : failWith(outcome)
  }

  if (parsed.kind === 'questions') {
    const questionsRequest = parsed
    const outcome = await callWithRetry(
      (jsonMode) => buildQuestionsRequest(questionsRequest, provider.model, { jsonMode }),
      (reply) => parseQuestionsReply(reply, questionsRequest.count),
    )
    return 'result' in outcome ? respond(200, { questions: outcome.result }) : failWith(outcome)
  }

  if (parsed.kind === 'course_lecture') {
    const lectureRequest = parsed
    const outcome = await callWithRetry(
      (jsonMode) => buildLectureRequest(lectureRequest, provider.model, { jsonMode }),
      (reply) => parseLectureReply(reply, lectureRequest.language),
    )
    return 'result' in outcome ? respond(200, { blocks: outcome.result }) : failWith(outcome)
  }

  const { kind, items, language } = parsed
  const collected: { id: string; vi: string }[] = []
  let firstFailure: Extract<ProviderOutcome<unknown>, { failure: string }> | null = null
  for (const batch of splitForProvider(items)) {
    const askedIds = new Set(batch.map((i) => i.id))
    const outcome = await callWithRetry(
      (jsonMode) => buildChatRequest(kind, batch, provider.model, { jsonMode }, language),
      (reply) => {
        const items = parseChatReply(reply, askedIds)
        return items && items.length > 0 ? items : null
      },
    )
    if ('result' in outcome) collected.push(...outcome.result)
    else firstFailure ??= outcome
  }
  if (collected.length > 0) return respond(200, { items: collected })
  return failWith(firstFailure)
})
