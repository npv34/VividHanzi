import { pickLocalized } from '../content/localized.ts'
import type { LectureBlock } from '../content/lecture.ts'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ContentLanguage } from '../content/types.ts'

// The function's contract (supabase/functions/lecture-ask/ask.ts); the app does not import from there.
export type Exchange = { question: string; answer: string }
/** `studied`: a Korean lecture (Chinese sends none, as before). */
export type AskRequest = { language: ContentLanguage; studied?: 'ko'; lesson: string; block: string; question: string; history: Exchange[] }
type Peek = { enabled: boolean; remaining?: number }
export type AskReply = { answer: string; remaining: number }

const MAX_BLOCK = 3000
const MAX_LESSON = 120

/** What went wrong, as far as the learner's screen cares. */
export type AskFailure = 'daily_limit' | 'app_limit' | 'disabled' | 'unauthorized' | 'failed'

/** What the learner sees in the block, for the AI; a quiz is only asked about after it was answered. */
export function blockText(block: LectureBlock, language: ContentLanguage): string {
  const pick = (text: Parameters<typeof pickLocalized>[0]) => pickLocalized(text, language)
  const lines: string[] = []
  if (block.type === 'say') {
    lines.push(pick(block.text))
    for (const { zh, pinyin, meaning, note } of block.examples) {
      lines.push(`${zh} (${pinyin})${meaning ? `: ${pick(meaning)}` : ''}`)
      if (note) lines.push(pick(note))
    }
  } else {
    const { question, explain } = block
    lines.push(pick(question.prompt))
    question.options.forEach((option, i) => lines.push(`${i + 1}. ${pick(option)}`))
    lines.push(`Right answer: ${pick(question.options[question.answer])}`)
    if (explain) lines.push(`Explanation: ${pick(explain)}`)
  }
  // Pinyin and meanings have no limit of their own, the server's 3000 does
  return lines.join('\n').slice(0, MAX_BLOCK)
}

const codeOf = async (error: unknown): Promise<AskFailure> => {
  const context = (error as { context?: unknown } | null)?.context
  if (!(context instanceof Response)) return 'failed'
  const body: unknown = await context.json().catch(() => null)
  const code = (body as { error?: unknown } | null)?.error
  if (context.status === 429 && (code === 'daily_limit' || code === 'app_limit')) return code
  if (context.status === 409 && code === 'disabled') return 'disabled'
  return context.status === 401 ? 'unauthorized' : 'failed'
}

/** One call; never retried here, as each one may cost money. Rejects with an AskFailure. */
async function call<T>(client: SupabaseClient, body: object): Promise<T> {
  let result
  try {
    result = await client.functions.invoke<T>('lecture-ask', { body })
  } catch {
    throw 'failed' satisfies AskFailure
  }
  if (result.error) throw await codeOf(result.error)
  return result.data as T
}

export async function peekLectureAsk(client: SupabaseClient): Promise<Peek> {
  const data = await call<Partial<Peek> | null>(client, { peek: true })
  if (typeof data?.enabled !== 'boolean') throw 'failed' satisfies AskFailure
  return { enabled: data.enabled, ...(typeof data.remaining === 'number' && { remaining: data.remaining }) }
}

export async function askLecture(client: SupabaseClient, request: AskRequest): Promise<AskReply> {
  const data = await call<Partial<AskReply> | null>(client, { ...request, lesson: request.lesson.slice(0, MAX_LESSON) })
  if (typeof data?.answer !== 'string' || typeof data.remaining !== 'number') throw 'failed' satisfies AskFailure
  return { answer: data.answer, remaining: data.remaining }
}
