import type { SupabaseClient } from '@supabase/supabase-js'
import type { AiFillItem, AiFillKind } from '../../../supabase/functions/ai-fill/request.ts'
import type { DraftQuestion, GrammarNoteReply, GrammarNoteRequest, PinyinItem, QuestionsRequest } from '../../../supabase/functions/ai-fill/reviewFixes.ts'
import type { GrammarChoice, ImportLesson, ImportOutline } from '../../../supabase/functions/ai-fill/courseImport.ts'
import type { ReviewResult, ReviewUnit } from '../../../supabase/functions/ai-fill/contentReview.ts'
import type { DraftBlock, LectureDraftRequest } from '../../../supabase/functions/ai-fill/lecture.ts'
import type { ReviseReply, ReviseRequest } from '../../../supabase/functions/ai-fill/revise.ts'
import type { AiFillResult } from './aiFill.ts'
import { toAdminApiError } from '../lib/apiError.ts'
import { text } from '../text.ts'

export type AiFillErrorCode =
  | 'daily_limit' | 'no_provider' | 'missing_key' | 'provider_not_allowed' | 'provider_error' | 'bad_request' | 'forbidden' | 'server_error' | 'network'

const CODES: readonly string[] = ['daily_limit', 'no_provider', 'missing_key', 'provider_not_allowed', 'provider_error', 'bad_request', 'forbidden', 'server_error']

export class AiFillError extends Error {
  code: AiFillErrorCode
  constructor(code: AiFillErrorCode) {
    super(code)
    this.name = 'AiFillError'
    this.code = code
  }
}

export function aiErrorMessage(error: unknown): string {
  const code = error instanceof AiFillError ? error.code : undefined
  return code === 'daily_limit' || code === 'no_provider' || code === 'missing_key' || code === 'provider_not_allowed' ? text.ai.errors[code] : text.ai.errors.other
}

async function errorCode(error: unknown): Promise<AiFillErrorCode> {
  const context = typeof error === 'object' && error !== null ? (error as { context?: unknown }).context : undefined
  if (!(context instanceof Response)) return 'network'
  try {
    const body: unknown = await context.json()
    const code = typeof body === 'object' && body !== null ? (body as { error?: unknown }).error : undefined
    if (typeof code === 'string' && CODES.includes(code)) return code as AiFillErrorCode
  } catch {
    // body is not JSON
  }
  return 'server_error'
}

async function invokeAiFill(client: SupabaseClient, body: Record<string, unknown>): Promise<unknown> {
  try {
    const result = await client.functions.invoke('ai-fill', { body })
    if (result.error) throw new AiFillError(await errorCode(result.error))
    return result.data
  } catch (error) {
    if (error instanceof AiFillError) throw error
    throw new AiFillError('network')
  }
}

export async function callAiFill(client: SupabaseClient, kind: AiFillKind, items: AiFillItem[], language: 'zh' | 'ko' = 'zh'): Promise<AiFillResult[]> {
  // Chinese sends no language: the function reads it as Chinese, like before
  const data = await invokeAiFill(client, { kind, items, ...(language !== 'zh' && { language }) })
  const list = typeof data === 'object' && data !== null ? (data as { items?: unknown }).items : undefined
  if (!Array.isArray(list)) throw new AiFillError('provider_error')
  return list.filter((r): r is AiFillResult => typeof r?.id === 'string' && typeof r?.vi === 'string')
}

export async function callPinyin(client: SupabaseClient, items: PinyinItem[]): Promise<{ id: string; pinyin: string }[]> {
  const data = await invokeAiFill(client, { kind: 'pinyin', items })
  const list = typeof data === 'object' && data !== null ? (data as { items?: unknown }).items : undefined
  if (!Array.isArray(list)) throw new AiFillError('provider_error')
  return list.filter((r): r is { id: string; pinyin: string } => typeof r?.id === 'string' && typeof r?.pinyin === 'string')
}

export async function callGrammarNote(client: SupabaseClient, req: GrammarNoteRequest): Promise<GrammarNoteReply> {
  const data = await invokeAiFill(client, { kind: 'grammar_note', ...req })
  const note = typeof data === 'object' && data !== null ? (data as { note?: GrammarNoteReply }).note : undefined
  if (typeof note !== 'object' || note === null) throw new AiFillError('provider_error')
  return note
}

export async function callContentReview(client: SupabaseClient, units: ReviewUnit[]): Promise<ReviewResult[]> {
  const data = await invokeAiFill(client, { kind: 'content_review', units })
  const list = typeof data === 'object' && data !== null ? (data as { results?: unknown }).results : undefined
  if (!Array.isArray(list)) throw new AiFillError('provider_error')
  return list.filter(
    (r): r is ReviewResult =>
      typeof r?.id === 'string' && typeof r?.ok === 'boolean' && Array.isArray(r?.issues) && r.issues.every((i: unknown) => typeof i === 'string'),
  )
}

export async function callQuestions(client: SupabaseClient, req: QuestionsRequest): Promise<DraftQuestion[]> {
  const data = await invokeAiFill(client, { kind: 'questions', ...req })
  const questions = typeof data === 'object' && data !== null ? (data as { questions?: DraftQuestion[] }).questions : undefined
  if (!Array.isArray(questions)) throw new AiFillError('provider_error')
  return questions
}

export async function callLecture(client: SupabaseClient, request: LectureDraftRequest): Promise<DraftBlock[]> {
  const data = await invokeAiFill(client, { kind: 'course_lecture', ...request })
  const blocks = typeof data === 'object' && data !== null ? (data as { blocks?: DraftBlock[] }).blocks : undefined
  if (!Array.isArray(blocks)) throw new AiFillError('provider_error')
  return blocks
}

export async function callCourseOutline(client: SupabaseClient, digest: string, pageCount: number, language: 'zh' | 'ko' = 'zh'): Promise<ImportOutline> {
  const data = await invokeAiFill(client, { kind: 'course_outline', digest, pageCount, ...(language !== 'zh' && { language }) })
  const outline = typeof data === 'object' && data !== null ? (data as { outline?: ImportOutline }).outline : undefined
  if (!Array.isArray(outline?.chapters)) throw new AiFillError('provider_error')
  return outline
}

/** `compose`: no book pages; `text` says what the lesson has and what the AI writes (see the compose prompts). */
export async function callCourseLesson(client: SupabaseClient, text: string, title: string, grammar: GrammarChoice[], language: 'zh' | 'ko' = 'zh', opts: { compose?: true } = {}): Promise<ImportLesson> {
  const data = await invokeAiFill(client, { kind: 'course_lesson', text, title, grammar, ...(language !== 'zh' && { language }), ...(opts.compose && { compose: true }) })
  const lesson = typeof data === 'object' && data !== null ? (data as { lesson?: ImportLesson }).lesson : undefined
  if (typeof lesson !== 'object' || lesson === null) throw new AiFillError('provider_error')
  return lesson
}

export async function callRevise(client: SupabaseClient, request: ReviseRequest): Promise<ReviseReply> {
  const data = (await invokeAiFill(client, { kind: 'course_revise', ...request })) as Partial<ReviseReply> | null
  if (!Array.isArray(data?.changes) || !Array.isArray(data.lines)) throw new AiFillError('provider_error')
  return { changes: data.changes, lines: data.lines }
}

/** The API key itself never passes through the admin: `key_secret` is only the NAME of a function secret. */
export interface AiProvider {
  id: string
  name: string
  base_url: string
  model: string
  key_secret: string
  is_active: boolean
  created_at: string
}

export type AiProviderInput = Pick<AiProvider, 'name' | 'base_url' | 'model' | 'key_secret'> & { id?: string }

export async function listAiProviders(client: SupabaseClient): Promise<AiProvider[]> {
  const { data, error } = await client.from('ai_providers').select('*').order('created_at', { ascending: true })
  if (error) throw toAdminApiError(error)
  return (data ?? []) as AiProvider[]
}

export async function saveAiProvider(client: SupabaseClient, row: AiProviderInput): Promise<void> {
  const { id, ...fields } = row
  const { error } = id
    ? await client.from('ai_providers').update(fields).eq('id', id)
    : await client.from('ai_providers').insert(fields)
  if (error) throw toAdminApiError(error)
}

export async function deleteAiProvider(client: SupabaseClient, id: string): Promise<void> {
  const { error } = await client.from('ai_providers').delete().eq('id', id)
  if (error) throw toAdminApiError(error)
}

export async function setActiveAiProvider(client: SupabaseClient, id: string): Promise<void> {
  const { error } = await client.rpc('set_active_ai_provider', { p_id: id })
  if (error) throw toAdminApiError(error)
}

export async function getLearnerInsights(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.from('ai_settings').select('learner_insights').single()
  if (error) throw toAdminApiError(error)
  return (data as { learner_insights?: boolean }).learner_insights === true
}

export async function setLearnerInsights(client: SupabaseClient, on: boolean): Promise<void> {
  const { error } = await client.from('ai_settings').update({ learner_insights: on }).eq('id', true)
  if (error) throw toAdminApiError(error)
}

export async function getLectureAsk(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.from('ai_settings').select('lecture_ask').single()
  if (error) throw toAdminApiError(error)
  return (data as { lecture_ask?: boolean }).lecture_ask === true
}

export async function setLectureAsk(client: SupabaseClient, on: boolean): Promise<void> {
  const { error } = await client.from('ai_settings').update({ lecture_ask: on }).eq('id', true)
  if (error) throw toAdminApiError(error)
}

/** AI calls each user may make per day (the ai_settings row, admins only). */
export async function getAiDailyLimit(client: SupabaseClient): Promise<number> {
  const { data, error } = await client.from('ai_settings').select('daily_limit').single()
  if (error) throw toAdminApiError(error)
  return (data as { daily_limit: number }).daily_limit
}

export async function setAiDailyLimit(client: SupabaseClient, limit: number): Promise<void> {
  const { error } = await client.from('ai_settings').update({ daily_limit: limit }).eq('id', true)
  if (error) throw toAdminApiError(error)
}

/** One person's AI calls today for one task; kind null = calls made before tasks were counted. */
export type AiUsageRow = { user_id: string; display_name: string | null; email: string | null; kind: string | null; calls: number }

/** Every teacher's and admin's AI calls today, by task (admins only). */
export async function getAiUsageToday(client: SupabaseClient): Promise<AiUsageRow[]> {
  const { data, error } = await client.rpc('ai_usage_today')
  if (error) throw toAdminApiError(error)
  return (data ?? []) as AiUsageRow[]
}

/** Questions learners asked the AI lecturer today, the whole app (admins only). */
export async function getLectureAskToday(client: SupabaseClient): Promise<number> {
  const { data, error } = await client.rpc('lecture_ask_today')
  if (error) throw toAdminApiError(error)
  return Number(data)
}
