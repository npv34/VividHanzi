import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Button } from '../../../src/components/ui/Button.tsx'
import { PageHeader } from '../../../src/components/ui/PageHeader.tsx'
import { playSound, type SoundKind } from '../../../src/features/sounds/sounds.ts'
import { useAdminAuth } from '../auth/adminAuthContext.ts'
import { useToast } from '../components/toastContext.ts'
import { useAudioPlayer } from '../components/useAudioPlayer.ts'
import { text } from '../text.ts'
import { checkSoundFile, type SoundCheck } from './checkSoundFile.ts'
import { getAppSounds, resetSound, soundPublicUrl, uploadSound, type AppSounds } from './soundsApi.ts'

const KINDS: SoundKind[] = ['correct', 'wrong', 'finish']
const CHECK_MESSAGES: Record<Exclude<SoundCheck, { ok: true }>['reason'], string> = {
  type: text.sounds.badType,
  size: text.sounds.tooBig,
  length: text.sounds.tooLong,
  decode: text.sounds.unreadable,
}

/** The right / wrong / finish sounds learners hear: upload a file, or go back to the built-in one. */
export function SoundsPage() {
  const auth = useAdminAuth()
  const client = auth.status === 'ready' ? auth.client : null
  const [sounds, setSounds] = useState<AppSounds | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    if (!client) return
    let cancelled = false
    getAppSounds(client).then(
      (loaded) => !cancelled && setSounds(loaded),
      () => !cancelled && setLoadFailed(true),
    )
    return () => {
      cancelled = true
    }
  }, [client])

  return (
    <>
      <PageHeader title={text.sounds.title} />
      <p className="mb-6 text-ink-muted">{text.sounds.intro}</p>
      {loadFailed && (
        <p role="alert" className="mb-4 text-danger">
          {text.sounds.loadFailed}
        </p>
      )}
      {client && sounds && (
        <div className="flex flex-col gap-4">
          {KINDS.map((kind) => (
            <SoundRow key={kind} client={client} kind={kind} path={sounds[kind]} onChange={(path) => setSounds((current) => current && { ...current, [kind]: path })} />
          ))}
        </div>
      )}
    </>
  )
}

function SoundRow({ client, kind, path, onChange }: { client: SupabaseClient; kind: SoundKind; path: string | null; onChange: (path: string | null) => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const inputId = `sound-${kind}`
  const player = useAudioPlayer()
  // shortcut: the built-in sound has no end event, shown for a fixed 1.2 s (its longest is ~1 s); give sounds.ts an onEnd if that drifts
  const [synthPlaying, setSynthPlaying] = useState(false)
  const playing = player.playing !== null || synthPlaying

  const upload = async (file: File) => {
    setProblem(null)
    const check = await checkSoundFile(file)
    if (!check.ok) return setProblem(CHECK_MESSAGES[check.reason])
    setBusy(true)
    try {
      onChange(await uploadSound(client, kind, file, path))
      toast.success(text.sounds.saved)
    } catch {
      toast.error(text.sounds.failed)
    } finally {
      setBusy(false)
    }
  }
  const reset = async () => {
    setBusy(true)
    try {
      await resetSound(client, kind, path)
      onChange(null)
      toast.success(text.sounds.resetDone)
    } catch {
      toast.error(text.sounds.failed)
    } finally {
      setBusy(false)
    }
  }
  const play = () => {
    if (path) return player.play(kind, soundPublicUrl(client, path))
    playSound(kind)
    setSynthPlaying(true)
    setTimeout(() => setSynthPlaying(false), 1200)
  }

  return (
    <fieldset className="rounded-xl border border-line bg-surface p-4" disabled={busy}>
      <legend className="px-1 font-semibold">{text.sounds[kind]}</legend>
      <p className="text-ink-muted">{path ? text.sounds.custom : text.sounds.default}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="secondary" className="min-h-11" onClick={playing && path ? player.stop : play}>
          <span aria-hidden="true">{playing ? '■ ' : '▶ '}</span>
          {playing ? text.sounds.playing : text.sounds.play}
        </Button>
        <label htmlFor={inputId} className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-line px-4 font-medium hover:bg-paper has-[:focus-visible]:outline-2">
          {text.sounds.upload}
          <input
            id={inputId}
            type="file"
            accept=".mp3,.m4a,.aac,.wav"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void upload(file)
            }}
          />
        </label>
        {path && (
          <Button variant="secondary" className="min-h-11" onClick={() => void reset()}>
            {text.sounds.reset}
          </Button>
        )}
      </div>
      {problem && (
        <p role="alert" className="mt-2 text-danger">
          {problem}
        </p>
      )}
    </fieldset>
  )
}
