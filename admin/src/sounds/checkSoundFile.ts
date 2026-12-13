/** By extension: phones may give an empty or odd File.type. No ogg/webm: iPhones can't play them. */
const TYPES: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav' }
const MAX_BYTES = 204800
const MAX_SECONDS = 3

export type SoundCheck = { ok: true; contentType: string; ext: string } | { ok: false; reason: 'type' | 'size' | 'length' | 'decode' }

/** Whether an admin's file can be a feedback sound; `measureSeconds` decodes it to read its length. */
export async function checkSoundFile(file: File, measureSeconds: (file: File) => Promise<number> = decodedSeconds): Promise<SoundCheck> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const contentType = TYPES[ext]
  if (!contentType) return { ok: false, reason: 'type' }
  if (file.size > MAX_BYTES) return { ok: false, reason: 'size' }
  let seconds: number
  try {
    seconds = await measureSeconds(file)
  } catch {
    return { ok: false, reason: 'decode' }
  }
  if (seconds > MAX_SECONDS) return { ok: false, reason: 'length' }
  return { ok: true, contentType, ext }
}

async function decodedSeconds(file: File): Promise<number> {
  const context = new AudioContext()
  try {
    return (await context.decodeAudioData(await file.arrayBuffer())).duration
  } finally {
    void context.close()
  }
}
