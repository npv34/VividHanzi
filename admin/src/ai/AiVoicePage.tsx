import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Button } from '../../../src/components/ui/Button.tsx'
import { PageHeader } from '../../../src/components/ui/PageHeader.tsx'
import { useAdminAuth } from '../auth/adminAuthContext.ts'
import { allClips, audioStatus, existingClipNames, generateClips, publishedClips, type ContentClips } from './ttsAudio.ts'
import { useToast } from '../components/toastContext.ts'
import { text } from '../text.ts'
import {
  checkElevenLabs, getKeyStatus, getMonthUsage, getTtsSettings, listModels, listVoices, previewVoice, saveTtsSettings, setTtsKey, TtsError,
  type KeyStatus, type Model, type ProviderId, type TtsSettings, type Voice,
} from './ttsApi.ts'

const t = text.tts
const inputClasses = 'w-full rounded-xl border border-line bg-surface px-3 py-2'
const box = 'flex flex-col gap-3 rounded-xl border border-line bg-surface p-4'
const PROVIDERS: ProviderId[] = ['azure', 'elevenlabs']
const AZURE_REGIONS = ['southeastasia', 'eastasia', 'japaneast', 'koreacentral', 'australiaeast', 'centralindia', 'eastus', 'westus2', 'westeurope', 'northeurope']
/** Which voice each setting is for, and what it reads in a preview. */
const VOICE_FIELDS = [
  { key: 'voice_zh', lang: 'zh', gender: null },
  { key: 'voice_dialogue_female', lang: 'zh', gender: 'female' },
  { key: 'voice_dialogue_male', lang: 'zh', gender: 'male' },
  { key: 'voice_vi', lang: 'vi', gender: null },
] as const

const errorText = (error: unknown) => (error instanceof TtsError ? t.errors[error.code] : t.errors.provider_error)

/** Cấu hình AI › Giọng đọc: the provider and its key, the voices, and the monthly limit. */
export function AiVoicePage() {
  const auth = useAdminAuth()
  if (auth.status !== 'ready') return null
  return <VoiceSettings client={auth.client} />
}

function VoiceSettings({ client }: { client: SupabaseClient }) {
  const toast = useToast()
  const [saved, setSaved] = useState<TtsSettings | null>(null)
  const [form, setForm] = useState<TtsSettings | null>(null)
  const [keys, setKeys] = useState<KeyStatus[]>([])
  const [usage, setUsage] = useState<number | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    Promise.all([getTtsSettings(client), getKeyStatus(client), getMonthUsage(client)]).then(
      ([settings, status, chars]) => {
        if (cancelled) return
        setSaved(settings)
        setForm((current) => current ?? settings)
        setKeys(status)
        setUsage(chars)
      },
      () => !cancelled && setLoadFailed(true),
    )
    return () => {
      cancelled = true
    }
  }, [client, reload])

  if (loadFailed) {
    return (
      <>
        <PageHeader title={text.navAiVoice} />
        <p role="alert" className="text-danger">
          {t.loadError}
        </p>
      </>
    )
  }
  if (!form || !saved) return <PageHeader title={text.navAiVoice} />

  const changed = JSON.stringify(form) !== JSON.stringify(saved)
  const limitValid = Number.isInteger(form.monthly_char_limit) && form.monthly_char_limit >= 0 && form.monthly_char_limit <= 10_000_000
  const rateValid = form.slow_rate >= 0.5 && form.slow_rate <= 1
  const save = async () => {
    try {
      await saveTtsSettings(client, form)
      setSaved(form)
      toast.success(t.saved)
    } catch {
      toast.error(t.saveError)
    }
  }
  const keyOf = (provider: ProviderId) => keys.find((k) => k.provider === provider)

  return (
    <>
      <PageHeader
        title={text.navAiVoice}
        description={t.intro}
        actions={
          <Button variant="primary" disabled={!changed || !limitValid || !rateValid} onClick={() => void save()}>
            {t.save}
          </Button>
        }
      />
      <div className="flex max-w-3xl flex-col gap-6">
        <section className={box}>
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" checked={form.enabled} onChange={(event) => setForm({ ...form, enabled: event.target.checked })} />
            {t.enabled}
          </label>
          <p className="text-sm text-ink-muted">{t.enabledHint}</p>
        </section>

        <fieldset className={box}>
          <legend className="font-semibold">{t.provider}</legend>
          {PROVIDERS.map((provider) => (
            <ProviderRow
              key={provider}
              client={client}
              provider={provider}
              chosen={form.provider === provider}
              onChoose={() => setForm({ ...form, provider })}
              keyStatus={keyOf(provider)}
              onKeyChanged={() => setReload((n) => n + 1)}
            >
              {provider === 'azure' ? (
                <Select label={t.region} value={form.azure_region} options={AZURE_REGIONS.map((r) => [r, r])} onChange={(azure_region) => setForm({ ...form, azure_region })} />
              ) : (
                <>
                  <ModelSelect key={keyOf('elevenlabs')?.updated_at ?? ''} client={client} hasKey={keyOf('elevenlabs') !== undefined} value={form.elevenlabs_model} onChange={(elevenlabs_model) => setForm({ ...form, elevenlabs_model })} />
                  <p className="text-sm text-ink-muted">{t.elevenlabsNote}</p>
                </>
              )}
            </ProviderRow>
          ))}
        </fieldset>

        {/* A new list for another provider or key */}
        <Voices key={`${form.provider}:${keyOf(form.provider)?.updated_at ?? ''}`} client={client} form={form} setForm={setForm} hasKey={keyOf(form.provider) !== undefined} />

        <LessonAudio client={client} saved={saved} unsaved={changed} hasKey={keyOf(saved.provider) !== undefined} />

        <section className={box}>
          <NumberField label={t.slowRate} value={form.slow_rate} step={0.05} onChange={(slow_rate) => setForm({ ...form, slow_rate })} invalid={!rateValid} />
        </section>

        {/* ElevenLabs is capped by the plan bought there: the limit is Azure's only */}
        {form.provider === 'azure' && (
          <section className={box}>
            <h2 className="font-semibold">{t.usageTitle}</h2>
            <p>{usage === null ? '…' : t.usage(usage, saved.monthly_char_limit)}</p>
            <NumberField label={t.limit} value={form.monthly_char_limit} step={1000} onChange={(monthly_char_limit) => setForm({ ...form, monthly_char_limit })} invalid={!limitValid} />
            <p className="text-sm text-ink-muted">{t.limitHint}</p>
          </section>
        )}
      </div>
    </>
  )
}

type ProviderRowProps = {
  client: SupabaseClient
  provider: ProviderId
  chosen: boolean
  onChoose: () => void
  keyStatus: KeyStatus | undefined
  onKeyChanged: () => void
  children: ReactNode
}

/** How many of the clips read in the published content have a file with the saved voices, and the button that makes the rest. */
function LessonAudio({ client, saved, unsaved, hasKey }: { client: SupabaseClient; saved: TtsSettings; unsaved: boolean; hasKey: boolean }) {
  const [contents, setContents] = useState<ContentClips[] | null>(null)
  const [existing, setExisting] = useState<ReadonlySet<string> | null>(null)
  /** '' = all the published content; else a content id. */
  const [scope, setScope] = useState('')
  const [status, setStatus] = useState<Awaited<ReturnType<typeof audioStatus>> | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const stop = useRef(false)
  useEffect(() => () => void (stop.current = true), [])

  useEffect(() => {
    let cancelled = false
    Promise.all([publishedClips(client), existingClipNames(client)]).then(
      ([list, names]) => {
        if (cancelled) return
        setContents(list)
        setExisting(names)
      },
      () => !cancelled && setLoadFailed(true),
    )
    return () => {
      cancelled = true
    }
  }, [client, reload])
  // The chosen part, counted with the saved voices
  useEffect(() => {
    if (!contents || !existing) return
    let cancelled = false
    const clips = scope === '' ? allClips(contents) : (contents.find((c) => c.id === scope)?.clips ?? [])
    void audioStatus(saved, clips, existing).then((next) => !cancelled && setStatus(next))
    return () => {
      cancelled = true
    }
  }, [contents, existing, scope, saved])

  const run = async () => {
    if (!status) return
    stop.current = false
    setMessage(null)
    setProgress({ done: 0, total: status.missing.length })
    try {
      const made = await generateClips(client, status.missing, (done) => setProgress({ done, total: status.missing.length }), () => stop.current)
      setMessage(t.audioMade(made))
    } catch (error) {
      setMessage(`${t.audioMade((error as { made?: number }).made ?? 0)} ${errorText(error)}`)
    } finally {
      setProgress(null)
      setReload((n) => n + 1)
    }
  }

  const blocked = !hasKey ? t.audioNeedKey : unsaved ? t.audioSaveFirst : status && status.noVoice > 0 ? t.audioNeedVoices : null
  return (
    <section className={box}>
      <h2 className="font-semibold">{t.audioTitle}</h2>
      {loadFailed ? (
        <p role="alert" className="text-danger">
          {t.audioLoadError}
        </p>
      ) : !status ? (
        <p className="text-ink-muted">{t.audioLoading}</p>
      ) : (
        <>
          {contents && (
            <Select
              label={t.audioScope}
              value={scope}
              options={[['', t.audioScopeAll], ...contents.map((c): [string, string] => [c.id, `${t.audioKinds[c.kind]}: ${c.title}`])]}
              onChange={setScope}
            />
          )}
          <p>{t.audioStatus(status.done, status.total)}</p>
          {status.missing.length > 0 && <p className="text-sm text-ink-muted">{t.audioCost(status.missing.reduce((n, clip) => n + [...clip.text].length, 0))}</p>}
          {progress ? (
            <div className="flex flex-wrap items-center gap-3">
              <p role="status">{t.audioWorking(progress.done, progress.total)}</p>
              <Button variant="secondary" onClick={() => (stop.current = true)}>
                {t.audioStop}
              </Button>
            </div>
          ) : (
            status.missing.length > 0 && (
              <Button variant="secondary" className="self-start" disabled={blocked !== null} onClick={() => void run()}>
                {t.audioMake(status.missing.length)}
              </Button>
            )
          )}
          {blocked && !progress && <p className="text-sm text-ink-muted">{blocked}</p>}
          {message && (
            <p role="status" className="text-sm">
              {message}
            </p>
          )}
          <p className="text-sm text-ink-muted">{t.audioHint}</p>
        </>
      )}
    </section>
  )
}

/** A provider to choose, with its key: entered here, never shown back. */
function ProviderRow({ client, provider, chosen, onChoose, keyStatus, onKeyChanged, children }: ProviderRowProps) {
  const id = useId()
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [check, setCheck] = useState<string | null>(null)
  const [permissions, setPermissions] = useState<Awaited<ReturnType<typeof checkElevenLabs>> | null>(null)
  const checkPermissions = async () => {
    setBusy(true)
    setPermissions(null)
    setCheck(null)
    try {
      setPermissions(await checkElevenLabs(client))
    } catch (error) {
      setCheck(errorText(error))
    } finally {
      setBusy(false)
    }
  }
  const run = async (action: () => Promise<void>, done: string) => {
    setBusy(true)
    try {
      await action()
      toast.success(done)
      setEditing(false)
      setKey('') // not kept in memory once saved
      onKeyChanged()
    } catch {
      toast.error(t.keyError)
    } finally {
      setBusy(false)
    }
  }
  const test = async () => {
    setBusy(true)
    setCheck(null)
    try {
      const voices = await listVoices(client, provider)
      setCheck(t.keyOk(voices.length))
    } catch (error) {
      setCheck(errorText(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={`flex flex-col gap-3 rounded-xl border p-3 ${chosen ? 'border-accent' : 'border-line'}`}>
      <label className="flex items-center gap-2 font-medium">
        <input type="radio" name={`${id}-provider`} checked={chosen} onChange={onChoose} />
        {t.providerNames[provider]}
      </label>
      {children}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm">{keyStatus ? t.keySet(keyStatus.last4, keyStatus.updated_at.slice(0, 10)) : t.keyNone}</span>
        {!editing && (
          <Button variant="secondary" disabled={busy} onClick={() => setEditing(true)}>
            {keyStatus ? t.keyReplace : t.keyEnter}
          </Button>
        )}
        {keyStatus && !editing && (
          <>
            <Button variant="secondary" disabled={busy} onClick={() => void test()}>
              {t.keyTest}
            </Button>
            {provider === 'elevenlabs' && (
              <Button variant="secondary" disabled={busy} onClick={() => void checkPermissions()}>
                {t.permissionsCheck}
              </Button>
            )}
            <Button variant="danger-quiet" disabled={busy} onClick={() => void run(() => setTtsKey(client, provider, null), t.keyRemoved)}>
              {t.keyRemove}
            </Button>
          </>
        )}
      </div>
      {editing && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (key.trim()) void run(() => setTtsKey(client, provider, key.trim()), t.keySaved)
          }}
        >
          <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm font-medium">
            {t.keyLabel(t.providerNames[provider])}
            <input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(event) => setKey(event.target.value)} className={inputClasses} />
          </label>
          <Button type="submit" variant="secondary" disabled={busy || key.trim() === ''}>
            {t.keySave}
          </Button>
          <Button variant="secondary" onClick={() => (setEditing(false), setKey(''))}>
            {t.cancel}
          </Button>
        </form>
      )}
      {check && (
        <p role="status" className="text-sm">
          {check}
        </p>
      )}
      {permissions && (
        <div role="status" aria-label={t.permissionsTitle} className="flex flex-col gap-1 text-sm">
          <ul className="flex flex-col gap-1">
            {permissions.results.map(({ check: name, ok, failure }) => (
              <li key={name}>
                <span aria-hidden="true" className={ok ? 'text-success' : 'text-danger'}>
                  {ok ? '✓ ' : '✗ '}
                </span>
                {t.permissionNames[name]}: {ok ? t.permissionOk : t.errors[failure ?? 'provider_error']}
              </li>
            ))}
          </ul>
          {permissions.plan && <p>{t.plan(permissions.plan.tier, permissions.plan.used, permissions.plan.limit)}</p>}
        </div>
      )}
    </div>
  )
}

/** The four voices, from the chosen provider's list, each with a preview. */
function Voices({ client, form, setForm, hasKey }: { client: SupabaseClient; form: TtsSettings; setForm: (next: TtsSettings) => void; hasKey: boolean }) {
  const [voices, setVoices] = useState<Voice[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  const audio = useRef<HTMLAudioElement>(undefined)
  const toast = useToast()

  useEffect(() => {
    if (!hasKey) return
    let cancelled = false
    listVoices(client, form.provider).then(
      (list) => !cancelled && setVoices(list),
      (e) => !cancelled && setError(errorText(e)),
    )
    return () => {
      cancelled = true
    }
  }, [client, form.provider, hasKey])
  useEffect(() => () => audio.current?.pause(), [])

  const preview = async (field: (typeof VOICE_FIELDS)[number]['key'], voice: string, lang: 'zh' | 'vi') => {
    audio.current?.pause()
    setPlaying(field)
    try {
      const url = await previewVoice(client, { provider: form.provider, voice, lang, text: lang === 'zh' ? t.sampleZh : t.sampleVi })
      const player = new Audio(url)
      audio.current = player
      const done = () => (URL.revokeObjectURL(url), setPlaying((p) => (p === field ? null : p)))
      player.addEventListener('ended', done)
      player.addEventListener('pause', done)
      await player.play().catch(done)
    } catch (e) {
      setPlaying(null)
      toast.error(errorText(e))
    }
  }

  return (
    <section className={box}>
      <h2 className="font-semibold">{t.voicesTitle}</h2>
      {!hasKey ? (
        <p className="text-ink-muted">{t.voicesNeedKey}</p>
      ) : error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : !voices ? (
        <p className="text-ink-muted">{t.voicesLoading}</p>
      ) : (
        VOICE_FIELDS.map(({ key, lang, gender }) => {
          const fits = voices.filter((v) => (v.lang === lang || v.lang === 'any') && (gender === null || v.gender === gender || v.gender === 'neutral'))
          const value = form[key]
          return (
            <div key={key} className="flex flex-wrap items-end gap-2">
              <Select
                label={t.voiceLabels[key]}
                value={value ?? ''}
                options={[['', t.voiceNone], ...fits.map((v) => [v.id, `${v.name} (${t.genders[v.gender]})`] as [string, string])]}
                onChange={(id) => setForm({ ...form, [key]: id === '' ? null : id })}
              />
              <Button variant="secondary" disabled={!value || playing !== null} aria-label={`${t.preview}: ${t.voiceLabels[key]}`} onClick={() => value && void preview(key, value, lang)}>
                {playing === key ? t.previewing : `▶ ${t.preview}`}
              </Button>
            </div>
          )
        })
      )}
    </section>
  )
}

/** Used when the key may not list models (no Models permission): ElevenLabs' usual ones, all reading Chinese and Vietnamese. */
const KNOWN_MODELS: Model[] = [
  { id: 'eleven_multilingual_v2', name: 'Eleven Multilingual v2', zh: true, vi: true },
  { id: 'eleven_v3', name: 'Eleven v3', zh: true, vi: true },
  { id: 'eleven_turbo_v2_5', name: 'Eleven Turbo v2.5', zh: true, vi: true },
  { id: 'eleven_flash_v2_5', name: 'Eleven Flash v2.5', zh: true, vi: true },
]

/** ElevenLabs' models, read from its API once there is a key; the saved one stays listed. */
function ModelSelect({ client, hasKey, value, onChange }: { client: SupabaseClient; hasKey: boolean; value: string; onChange: (value: string) => void }) {
  const [models, setModels] = useState<Model[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fallback, setFallback] = useState(false)
  useEffect(() => {
    if (!hasKey) return
    let cancelled = false
    listModels(client).then(
      (list) => !cancelled && setModels(list),
      (e) => {
        if (cancelled) return
        // Not a reason to block the choice: the usual models are listed instead
        if (e instanceof TtsError && e.code === 'missing_permission') {
          setFallback(true)
          setModels(KNOWN_MODELS)
        } else setError(errorText(e))
      },
    )
    return () => {
      cancelled = true
    }
  }, [client, hasKey])
  const languages = (m: Model) => (m.zh && m.vi ? t.modelBoth : m.zh ? t.modelZhOnly : m.vi ? t.modelViOnly : t.modelNeither)
  const options: [string, string][] = (models ?? []).map((m) => [m.id, `${m.name} · ${languages(m)}`])
  if (!options.some(([id]) => id === value)) options.unshift([value, value])
  return (
    <div className="flex flex-col gap-1">
      <Select label={t.model} value={value} options={options} onChange={onChange} />
      {!hasKey ? (
        <p className="text-sm text-ink-muted">{t.modelsNeedKey}</p>
      ) : error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : fallback ? (
        <p className="text-sm text-ink-muted">{t.modelsFallback}</p>
      ) : (
        !models && <p className="text-sm text-ink-muted">{t.modelsLoading}</p>
      )}
    </div>
  )
}

function Select({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (value: string) => void }) {
  const id = useId()
  return (
    <div className="flex min-w-56 flex-1 flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={inputClasses}>
        {options.map(([v, name]) => (
          <option key={v} value={v}>
            {name}
          </option>
        ))}
      </select>
    </div>
  )
}

function NumberField({ label, value, step, onChange, invalid }: { label: string; value: number; step: number; onChange: (value: number) => void; invalid: boolean }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input id={id} type="number" step={step} value={value} aria-invalid={invalid} onChange={(event) => onChange(Number(event.target.value))} className={`${inputClasses} w-40`} />
    </div>
  )
}
