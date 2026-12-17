import type { SupabaseClient } from '@supabase/supabase-js'
import { CLIPS_PER_CALL, clipKey, type Clip, type VoiceSettings } from '../../../supabase/functions/tts/clipKey.ts'
import { parseCourseContent } from '../../../src/features/content/course.ts'
import { parseGrammarContent } from '../../../src/features/content/grammar.ts'
import { parseTopicSetContent } from '../../../src/features/content/topicSet.ts'
import { courseClips, grammarClips, topicSetClips, uniqueClips } from '../../../src/features/tts/clips.ts'
import { toAdminApiError } from '../lib/apiError.ts'
import { TtsError, type TtsErrorCode } from './ttsApi.ts'

/** Every clip the app reads in the published content, each once. */
export async function publishedClips(client: SupabaseClient): Promise<Clip[]> {
  const { data, error } = await client.from('content_published').select('kind, data')
  if (error) throw toAdminApiError(error)
  const clips = ((data ?? []) as { kind: string; data: unknown }[]).flatMap(({ kind, data: content }) => {
    if (kind === 'course') {
      const course = parseCourseContent(content)
      return course ? courseClips(course) : []
    }
    if (kind === 'grammar') {
      const grammar = parseGrammarContent(content)
      return grammar ? grammarClips(grammar) : []
    }
    if (kind === 'topic_set') {
      const topic = parseTopicSetContent(content)
      return topic ? topicSetClips(topic) : []
    }
    return []
  })
  return uniqueClips(clips)
}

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

/** What has a file with the saved voices, and what is still to make. `noVoice`: clips whose role has no voice chosen. */
export async function audioStatus(settings: VoiceSettings, clips: readonly Clip[], existing: ReadonlySet<string>): Promise<{ total: number; done: number; missing: Clip[]; noVoice: number }> {
  let done = 0
  let noVoice = 0
  const missing: Clip[] = []
  for (const clip of clips) {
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
