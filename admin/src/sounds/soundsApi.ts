import type { SupabaseClient } from '@supabase/supabase-js'
import type { SoundKind } from '../../../src/features/sounds/sounds.ts'
import { toAdminApiError } from '../lib/apiError.ts'
import { checkSoundFile } from './checkSoundFile.ts'

const BUCKET = 'app-sounds'
export type AppSounds = Record<SoundKind, string | null>

/** The one app_sounds row: each sound's file in the bucket, null for the built-in sound. */
export async function getAppSounds(client: SupabaseClient): Promise<AppSounds> {
  const { data, error } = await client.from('app_sounds').select('correct, wrong, finish').single()
  if (error) throw toAdminApiError(error)
  const row = data as AppSounds
  return { correct: row.correct ?? null, wrong: row.wrong ?? null, finish: row.finish ?? null }
}

async function saveColumn(client: SupabaseClient, kind: SoundKind, path: string | null): Promise<void> {
  const { error } = await client.from('app_sounds').update({ [kind]: path }).eq('id', true)
  if (error) throw toAdminApiError(error)
}

/** Best effort: a file left behind costs a few KB, not a broken page. */
async function removeQuietly(client: SupabaseClient, path: string | null): Promise<void> {
  if (!path) return
  try {
    await client.storage.from(BUCKET).remove([path])
  } catch {
    // ignored
  }
}

/**
 * Uploads under a new name (so learners' caches never keep the old sound), saves it as the
 * sound, then removes the previous file. If saving fails the new file is removed again.
 */
export async function uploadSound(client: SupabaseClient, kind: SoundKind, file: File, previous: string | null, now: () => number = Date.now): Promise<string> {
  const check = await checkSoundFile(file, async () => 0)
  if (!check.ok) throw new Error(`not a sound file: ${check.reason}`)
  const path = `${kind}-${now()}.${check.ext}`
  const { error } = await client.storage.from(BUCKET).upload(path, file, { contentType: check.contentType, upsert: false })
  if (error) throw toAdminApiError(error)
  try {
    await saveColumn(client, kind, path)
  } catch (failure) {
    await removeQuietly(client, path)
    throw failure
  }
  await removeQuietly(client, previous)
  return path
}

/** Back to the built-in sound. */
export async function resetSound(client: SupabaseClient, kind: SoundKind, previous: string | null): Promise<void> {
  await saveColumn(client, kind, null)
  await removeQuietly(client, previous)
}

export function soundPublicUrl(client: SupabaseClient, path: string): string {
  return client.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}
