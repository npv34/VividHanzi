/**
 * A clip of pre-generated speech and the name of its file. The app, the admin and the `tts`
 * function compute the same name from the same settings and text, so no list of files is kept:
 * a changed text or voice is simply another file. Plain TypeScript, no Deno APIs.
 */

/** Bump when the way files are made changes: every file is made again. */
export const KEY_VERSION = 1

/** Which configured voice reads it: Chinese words and sentences, a dialogue speaker, or Vietnamese. */
export type ClipRole = 'zh' | 'female' | 'male' | 'vi'
/** `say`: what the provider reads instead of `text`, when a teacher fixed how it is read (tts_overrides). */
export type Clip = { lang: 'zh' | 'vi' | 'ko'; text: string; role: ClipRole; slow: boolean; say?: string }

export type VoiceSettings = {
  provider: 'azure' | 'elevenlabs'
  elevenlabs_model: string
  voice_zh: string | null
  voice_dialogue_female: string | null
  voice_dialogue_male: string | null
  voice_vi: string | null
  /** Korean clips: the main voice and the dialogue ones, set apart from the Chinese ones. */
  voice_ko: string | null
  voice_ko_dialogue_female: string | null
  voice_ko_dialogue_male: string | null
  slow_rate: number | string
}

export const CLIP_MAX = 300
export const CLIPS_PER_CALL = 10

/** A Korean clip is read by the Korean voices: `zh` (the main role) by voice_ko, the dialogue roles by the Korean dialogue voices. */
export function voiceFor(settings: VoiceSettings, role: ClipRole, lang: Clip['lang'] = 'zh'): string | null {
  if (lang === 'ko' && role !== 'vi') return { zh: settings.voice_ko, female: settings.voice_ko_dialogue_female, male: settings.voice_ko_dialogue_male }[role]
  return { zh: settings.voice_zh, female: settings.voice_dialogue_female, male: settings.voice_dialogue_male, vi: settings.voice_vi }[role]
}

export const clipRate = (settings: VoiceSettings, clip: Clip): number => (clip.slow ? Number(settings.slow_rate) : 1)

/** The file name (without extension), or null when no voice is chosen for its role. */
export async function clipKey(settings: VoiceSettings, clip: Clip): Promise<string | null> {
  const voice = voiceFor(settings, clip.role, clip.lang)
  if (!voice) return null
  const model = settings.provider === 'elevenlabs' ? settings.elevenlabs_model : ''
  // A fixed reading is part of the name only when there is one: the files made before stay valid
  const say = clip.say?.trim()
  const payload = JSON.stringify([KEY_VERSION, settings.provider, model, voice, clip.lang, clipRate(settings, clip), clip.text.trim(), ...(say ? [say] : [])])
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32)
}

const ROLES: readonly ClipRole[] = ['zh', 'female', 'male', 'vi']

/** Fixed readings by language and text. */
export type Overrides = ReadonlyMap<string, string>
export const overrideId = (lang: Clip['lang'], text: string): string => `${lang}|${text.trim()}`

/** The clip with its fixed reading, if a teacher gave one. */
export function withOverride<T extends Omit<Clip, 'say'>>(clip: T, overrides: Overrides): T & { say?: string } {
  const say = overrides.get(overrideId(clip.lang, clip.text))
  return say ? { ...clip, say } : clip
}

/** Clips sent to the function: at most CLIPS_PER_CALL, each short and well formed; null otherwise. */
export function parseClips(value: unknown): Clip[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > CLIPS_PER_CALL) return null
  const clips: Clip[] = []
  for (const raw of value) {
    const { lang, text, role, slow, say } = (raw ?? {}) as Record<string, unknown>
    if ((lang !== 'zh' && lang !== 'vi' && lang !== 'ko') || typeof text !== 'string' || text.trim() === '' || text.length > CLIP_MAX) return null
    if (!ROLES.includes(role as ClipRole) || typeof slow !== 'boolean') return null
    if (say !== undefined && (typeof say !== 'string' || say.trim() === '' || say.length > CLIP_MAX)) return null
    clips.push({ lang, text: text.trim(), role: role as ClipRole, slow, ...(typeof say === 'string' && { say: say.trim() }) })
  }
  return clips
}

/** What is kept beside an mp3: when each character of the text starts, where the provider says (ms). */
export type ClipTimings = { v: 1; chars: string[]; startMs: number[] } | { v: 1; chars: null; startMs: null }
