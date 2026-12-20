import type { SupabaseClient } from '@supabase/supabase-js'
import { CLIPS_PER_CALL, clipKey, withOverride, type Clip, type Overrides, type VoiceSettings } from '../../../supabase/functions/tts/clipKey.ts'
import { courseLanguage, parseCourseContent } from '../../../src/features/content/course.ts'
import { parseGrammarContent } from '../../../src/features/content/grammar.ts'
import { parseTopicSetContent } from '../../../src/features/content/topicSet.ts'
import { courseClips, grammarClips, topicSetClips, uniqueClips } from '../../../src/features/tts/clips.ts'
import { contentTitle } from '../content/contentApi.ts'
import { toAdminApiError } from '../lib/apiError.ts'
import { TtsError, type TtsErrorCode } from './ttsApi.ts'

/** A piece of published content and the clips the app reads in it, each once. */
export type ContentClips = { id: string; kind: 'course' | 'grammar' | 'topic_set'; title: string; clips: Clip[] }

/** The published courses, grammar notes and topics that have something to read, by kind then title. */
export async function publishedClips(client: SupabaseClient): Promise<ContentClips[]> {
  const { data, error } = await client.from('content_published').select('content_id, kind, data')
  if (error) throw toAdminApiError(error)
  const order = { course: 0, topic_set: 1, grammar: 2 } as const
  return ((data ?? []) as { content_id: string; kind: string; data: unknown }[])
    .flatMap(({ content_id: id, kind, data: content }): ContentClips[] => {
      if (kind !== 'course' && kind !== 'grammar' && kind !== 'topic_set') return []
      const clips = uniqueClips(clipsOf(kind, content))
      return clips.length > 0 ? [{ id, kind, title: contentTitle(kind, content), clips }] : []
    })
    .toSorted((a, b) => order[a.kind] - order[b.kind] || a.title.localeCompare(b.title, 'vi'))
}

/** All of them, each clip once. */
export const allClips = (contents: readonly ContentClips[]): Clip[] => uniqueClips(contents.flatMap((c) => c.clips))

function clipsOf(kind: string, content: unknown): Clip[] {
  if (kind === 'course') {
    const course = parseCourseContent(content)
    // The voices are Chinese ones: a Korean course is not read until it has its own
    return course && courseLanguage(course) === 'zh' ? courseClips(course) : []
  }
  if (kind === 'grammar') {
    const grammar = parseGrammarContent(content)
    return grammar ? grammarClips(grammar) : []
  }
  const topic = parseTopicSetContent(content)
  return topic ? topicSetClips(topic) : []
}

/** Characters read more than one way: words holding one are worth listening to again (ElevenLabs can't be told which reading). */
const POLYPHONES = new Set('好了长还行重得都乐差为地着觉便调种发数只少教空难当相会传降应转假曾背藏朝处冲供恶分干更观和横华几济间将角结卷看累量露落没模难宁片仆铺强切曲任散色扇参省胜盛识似属宿说调挑通吐尾鲜相校兴血压咽要叶应晕载择扎占涨正中种转')

/** Short words (four characters at most) holding a polyphonic character. */
export const hasPolyphone = (clip: Clip): boolean => clip.lang === 'zh' && [...clip.text].length <= 4 && [...clip.text].some((c) => POLYPHONES.has(c))

const PAGE = 1000

/** The clips that have a file, by name. */
export async function existingClipNames(client: SupabaseClient): Promise<Set<string>> {
  const names = new Set<string>()
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await client.storage.from('tts-audio').list('', { limit: PAGE, offset })
    if (error) throw toAdminApiError(error)
    for (const file of data ?? []) if (file.name.endsWith('.mp3')) names.add(file.name.slice(0, -4))
    if (!data || data.length < PAGE) return names
  }
}

/**
 * What has a file with the saved voices and fixed readings, and what is still to make (with its
 * fixed reading). `noVoice`: clips whose role has no voice chosen.
 */
export async function audioStatus(settings: VoiceSettings, clips: readonly Clip[], existing: ReadonlySet<string>, overrides: Overrides = new Map()): Promise<{ total: number; done: number; missing: Clip[]; noVoice: number }> {
  let done = 0
  let noVoice = 0
  const missing: Clip[] = []
  for (const plain of clips) {
    const clip = withOverride(plain, overrides)
    const key = await clipKey(settings, clip)
    if (key === null) noVoice++
    else if (existing.has(key)) done++
    else missing.push(clip)
  }
  return { total: clips.length, done, missing, noVoice }
}

const CODES: readonly string[] = ['no_key', 'no_voice', 'bad_key', 'missing_permission', 'free_tier_blocked', 'quota_exceeded', 'provider_limit', 'monthly_limit', 'provider_error']

/**
 * Makes the missing files, a few clips per call. `onProgress` gets how many are done; stops at the
 * first failure (reported with how many were made) or when `stopped()` says so.
 */
export async function generateClips(client: SupabaseClient, clips: readonly Clip[], onProgress: (done: number) => void, stopped: () => boolean): Promise<number> {
  let done = 0
  for (let i = 0; i < clips.length && !stopped(); i += CLIPS_PER_CALL) {
    const batch = clips.slice(i, i + CLIPS_PER_CALL)
    let result: { data: unknown; error: unknown }
    try {
      result = await client.functions.invoke('tts', { body: { action: 'generate', clips: batch } })
    } catch {
      throw new TtsError('network')
    }
    if (result.error) {
      const context = (result.error as { context?: unknown }).context
      const body = context instanceof Response ? await context.json().catch(() => null) : null
      const code = (body as { error?: unknown } | null)?.error
      throw Object.assign(new TtsError(typeof code === 'string' && CODES.includes(code) ? (code as TtsErrorCode) : context instanceof Response ? 'provider_error' : 'network'), {
        made: done + Number((body as { made?: unknown } | null)?.made ?? 0),
      })
    }
    done += batch.length
    onProgress(done)
  }
  return done
}

/** The public address of a clip's file, to listen to it. */
export function clipFileUrl(client: SupabaseClient, key: string): string {
  return client.storage.from('tts-audio').getPublicUrl(`${key}.mp3`).data.publicUrl
}
