/**
 * Plays the pre-generated speech files (docs/superpowers/specs/2026-12-17-tts-audio-design.md):
 * one shared <audio>, the file named from the public settings and the text, kept in a cache for
 * offline use. A line without a file is handed back to the device voice by the caller.
 */
import { clipKey, overrideId, voiceFor, withOverride, type Clip, type ClipTimings, type VoiceSettings } from '../../../supabase/functions/tts/clipKey.ts'
import type { SupabaseConfig } from '../account/supabase.ts'
import { readJson, writeJson, type KeyValueStorage } from '../../lib/storage.ts'

/** What learners may read of the settings (tts_public). */
export type ClipSettings = VoiceSettings & { enabled: boolean; version: number }

const SETTINGS_KEY = 'hanzivocab.ttsPublic'
const OVERRIDES_KEY = 'hanzivocab.ttsOverrides'
/** Not 'vividhanzi-…': the service worker deletes those on every update (see isOldAppCache). */
export const CLIPS_CACHE = 'tts-1'

let base: string | null = null
let settings: ClipSettings | null = null
/** Readings fixed by a teacher (tts_overrides): part of the file name. */
let overrides = new Map<string, string>()
const listeners = new Set<() => void>()

function apply(next: ClipSettings | null): void {
  settings = next
  listeners.forEach((fn) => fn())
}

export function subscribeClips(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function toOverrides(rows: unknown[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const row of rows) {
    const { lang, text, say } = (row ?? {}) as Record<string, unknown>
    if ((lang === 'zh' || lang === 'vi' || lang === 'ko') && typeof text === 'string' && typeof say === 'string') map.set(overrideId(lang, text), say)
  }
  return map
}

const isSettings = (value: unknown): value is ClipSettings =>
  typeof value === 'object' && value !== null && typeof (value as ClipSettings).enabled === 'boolean' && typeof (value as ClipSettings).provider === 'string'

/** The saved settings at once, then the latest ones in the background. Never throws. */
export async function startClips(deps: { config: SupabaseConfig; fetchFn: typeof fetch; storage?: KeyValueStorage }): Promise<void> {
  const { config, fetchFn, storage } = deps
  base = `${config.url}/storage/v1/object/public/tts-audio/`
  const saved = readJson(SETTINGS_KEY, storage)
  const savedOverrides = readJson(OVERRIDES_KEY, storage)
  if (Array.isArray(savedOverrides)) overrides = toOverrides(savedOverrides)
  if (isSettings(saved)) apply(saved)
  const headers = { apikey: config.publishableKey, Authorization: `Bearer ${config.publishableKey}` }
  // The fixed readings first: the settings are what turns the files on
  try {
    const response = await fetchFn(`${config.url}/rest/v1/tts_overrides?select=lang,text,say`, { headers })
    const rows: unknown = response.ok ? await response.json() : null
    if (Array.isArray(rows)) {
      writeJson(OVERRIDES_KEY, rows, storage)
      overrides = toOverrides(rows)
    }
  } catch {
    // Offline: the saved ones stay
  }
  try {
    const response = await fetchFn(`${config.url}/rest/v1/tts_public?select=*`, { headers })
    if (!response.ok) return
    const rows: unknown = await response.json()
    const row = Array.isArray(rows) ? rows[0] : undefined
    if (!isSettings(row)) return
    writeJson(SETTINGS_KEY, row, storage)
    apply(row)
  } catch {
    // Offline: the saved settings stay
  }
}

/** The learner's choice (Settings): the cloud files, or the browser's voices. */
let source: 'cloud' | 'device' = 'cloud'
export function setVoiceSource(next: 'cloud' | 'device'): void {
  if (next === source) return
  source = next
  listeners.forEach((fn) => fn())
}

/** The files can be played: the feature is on and its settings are known, whatever the learner chose. */
export const clipsAvailable = (): boolean => base !== null && settings?.enabled === true

/** Whether files are played: available, and the learner did not choose the browser's voices. */
export const clipsOn = (): boolean => clipsAvailable() && source === 'cloud'

/** Files for this language. Chinese and Vietnamese as ever; Korean only once a Korean voice is set (settings saved before it have none). */
export const clipsOnFor = (lang: Clip['lang']): boolean => clipsOn() && (lang !== 'ko' || !!voiceFor(settings!, 'zh', 'ko'))

let audio: HTMLAudioElement | undefined
function player(): HTMLAudioElement | undefined {
  if (!audio && typeof Audio !== 'undefined') audio = new Audio()
  return audio
}

/** A blank sound: played muted on the first tap, so the shared element may play later without one (iOS). */
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='

/** The first tap, whatever it is on, unlocks the shared element. Returns how to stop listening. */
export function unlockClipsOnTap(): () => void {
  const stop = () => document.removeEventListener('click', unlock, true)
  const unlock = () => {
    const element = player()
    if (!element || !element.paused) return stop()
    element.muted = true
    element.src = SILENT
    void element.play().then(
      () => {
        element.pause()
        element.muted = false
        stop()
      },
      () => (element.muted = false),
    )
  }
  document.addEventListener('click', unlock, true)
  return stop
}

/** The file of a clip from the cache, else downloaded and kept; null when there is none. */
async function fetchFile(url: string): Promise<Response | null> {
  const cache = await globalThis.caches?.open(CLIPS_CACHE).catch(() => undefined)
  const cached = await cache?.match(url)
  if (cached) return cached
  try {
    const response = await fetch(url)
    if (!response.ok) return null
    await cache?.put(url, response.clone()).catch(() => {})
    return response
  } catch {
    return null
  }
}

/** Where each character of `text` starts in the file (ms), by UTF-16 index, when the timings line up with it. */
export function charStarts(text: string, timings: ClipTimings | null): { at: number; ms: number }[] {
  if (!timings?.chars || timings.chars.join('') !== text) return []
  let at = 0
  return timings.chars.map((char, i) => {
    const start = { at, ms: timings.startMs[i]! }
    at += char.length
    return start
  })
}

type Events = { onLine?: (index: number) => void; onBoundary?: (index: number, charIndex: number) => void }
export type ClipLine = { clip: Omit<Clip, 'slow'>; slow: boolean }
/** Plays one line with the device voice instead; `done(heard)`. */
export type DeviceLine = (index: number, done: (heard: boolean) => void) => void

let token = 0
/** Waits for the line being played to end: called with false when it is cut. */
let finishCurrent: ((played: boolean) => void) | undefined

/** Stops what plays; a reading that was going on ends as cut. */
export function stopClips(): void {
  token++
  const finish = finishCurrent
  finishCurrent = undefined
  audio?.pause()
  finish?.(false)
}

/**
 * Plays the lines one after another, each from its file when there is one, else from `device`.
 * `onEnd(true)` once all were heard, `onEnd(false)` when cut short or nothing could be heard.
 * Before the first tap a browser may refuse to play: the reading starts again at the next tap.
 */
export function playLines(lines: readonly ClipLine[], onEnd: (completed: boolean) => void, events: Events, device: DeviceLine): void {
  stopClips()
  const mine = ++token
  const live = () => token === mine
  void (async () => {
    let heardAll = true
    for (const [index, line] of lines.entries()) {
      if (!live()) return onEnd(false)
      const outcome = await playOne(line, index, events, live)
      if (outcome === 'refused') {
        // As the device voice does: said at once, read again from the start at the next tap
        onEnd(false)
        return waitForTap(() => live() && playLines(lines, onEnd, events, device))
      }
      if (outcome === 'cut') return onEnd(false)
      if (outcome === 'missing') {
        const heard = await new Promise<boolean>((resolve) => device(index, resolve))
        if (!live()) return onEnd(false)
        heardAll &&= heard
      }
    }
    onEnd(heardAll)
  })()
}

async function playOne(line: ClipLine, index: number, events: Events, live: () => boolean): Promise<'played' | 'missing' | 'cut' | 'refused'> {
  const current = settings
  const element = player()
  if (!current || !base || !element) return 'missing'
  // One file per text: slow is the same file played slower (pitch kept)
  const key = await clipKey(current, withOverride({ ...line.clip, slow: false }, overrides))
  if (!key) return 'missing'
  const [file, timingsFile] = await Promise.all([fetchFile(`${base}${key}.mp3`), fetchFile(`${base}${key}.json`)])
  if (!live()) return 'cut'
  if (!file) return 'missing'
  const blob = await file.blob().catch(() => null)
  const timings = (await timingsFile?.json().catch(() => null)) as ClipTimings | null
  if (!live()) return 'cut'
  if (!blob) return 'missing'
  const url = URL.createObjectURL(blob)
  const starts = charStarts(line.clip.text, timings)
  element.src = url
  element.playbackRate = line.slow ? Number(current.slow_rate) : 1
  element.preservesPitch = true
  try {
    return await new Promise((resolve) => {
      let next = 0
      let frame = 0
      const follow = () => {
        const ms = element.currentTime * 1000
        while (next < starts.length && starts[next]!.ms <= ms) {
          // Moved on outside the call: `onBoundary?.(…)` skips its arguments when there is none, and the loop would never end
          const { at } = starts[next++]!
          events.onBoundary?.(index, at)
        }
        if (next < starts.length && !element.paused) frame = requestAnimationFrame(follow)
      }
      const settle = (outcome: 'played' | 'missing' | 'cut') => {
        cancelAnimationFrame(frame)
        element.onended = element.onerror = null
        if (finishCurrent === finish) finishCurrent = undefined
        resolve(outcome)
      }
      const finish = (played: boolean) => settle(played ? 'played' : 'cut')
      finishCurrent = finish
      element.onended = () => settle('played')
      // A file that can't be decoded is as good as none
      element.onerror = () => settle('missing')
      element.play().then(
        () => {
          if (!live()) return
          events.onLine?.(index)
          follow()
        },
        (error: unknown) => {
          cancelAnimationFrame(frame)
          element.onended = element.onerror = null
          if (finishCurrent === finish) finishCurrent = undefined
          resolve((error as { name?: string })?.name === 'NotAllowedError' ? 'refused' : 'missing')
        },
      )
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Runs `retry` at the next tap, unless it is on a button or a link: that leads to something else. */
function waitForTap(retry: () => void): void {
  const tapped = (event: Event) => {
    document.removeEventListener('click', tapped)
    if (!(event.target instanceof Element && event.target.closest('button, a'))) retry()
  }
  document.addEventListener('click', tapped)
}
