import { useEffect, useId, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Button } from '../../../src/components/ui/Button.tsx'
import { PageHeader } from '../../../src/components/ui/PageHeader.tsx'
import { isAllowedKeySecret } from '../../../supabase/functions/ai-fill/request.ts'
import { useAdminAuth } from '../auth/adminAuthContext.ts'
import { Dialog } from '../components/Dialog.tsx'
import { useToast } from '../components/toastContext.ts'
import { text } from '../text.ts'
import { ProgressBar } from '../../../src/components/ui/ProgressBar.tsx'
import { APP_DAILY as LECTURE_ASK_DAILY } from '../../../supabase/functions/lecture-ask/ask.ts'
import { deleteAiProvider, getAiDailyLimit, getAiUsageToday, getLectureAskToday, type AiUsageRow, getLearnerInsights, getLectureAsk, setLearnerInsights, setLectureAsk, listAiProviders, saveAiProvider, setActiveAiProvider, setAiDailyLimit, type AiProvider } from './aiApi.ts'

const inputClasses = 'w-full rounded-xl border border-line bg-surface px-3 py-2'
const SAMPLE_URLS = [
  'https://api.openai.com/v1',
  'https://api.deepseek.com/v1',
  'https://generativelanguage.googleapis.com/v1beta/openai',
  'https://api.groq.com/openai/v1',
  'https://openrouter.ai/api/v1',
]
const EMPTY = { name: '', base_url: '', model: '', key_secret: '' }

export function AiProvidersPage() {
  const auth = useAdminAuth()
  const toast = useToast()
  const client = auth.status === 'ready' ? auth.client : null
  const [providers, setProviders] = useState<AiProvider[] | null>(null)
  const [reload, setReload] = useState(0)
  const [loadFailed, setLoadFailed] = useState(false)
  const [actionFailed, setActionFailed] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  useEffect(() => {
    if (!client) return
    let cancelled = false
    listAiProviders(client).then(
      (list) => {
        if (cancelled) return
        setProviders(list)
        setLoadFailed(false)
      },
      () => {
        if (!cancelled) setLoadFailed(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [client, reload])

  if (!client) return null
  // Errors stay in the dialog while it is open, otherwise they are a toast
  const act = async (action: () => Promise<void>, done: string) => {
    setActionFailed(false)
    try {
      await action()
      setReload((n) => n + 1)
      toast.success(done)
      return true
    } catch {
      if (dialogOpen) setActionFailed(true)
      else toast.error(text.ai.actionError)
      return false
    }
  }
  const closeDialog = () => (setActionFailed(false), setDialogOpen(false), setEditingId(null), setForm(EMPTY))
  const secretInvalid = form.key_secret !== '' && !isAllowedKeySecret(form.key_secret)
  const urlInvalid = form.base_url !== '' && !form.base_url.trim().startsWith('https://')
  const complete = Object.values(form).every((v) => v.trim() !== '') && !secretInvalid && !urlInvalid
  const field = (key: keyof typeof EMPTY, label: string) => (
    <label className="flex flex-col gap-1 font-medium">
      {label}
      <input
        value={form[key]}
        onChange={(event) => setForm({ ...form, [key]: event.target.value })}
        aria-invalid={(key === 'key_secret' && secretInvalid) || (key === 'base_url' && urlInvalid)}
        autoComplete="off"
        className={`${inputClasses} font-normal`}
      />
    </label>
  )

  return (
    <>
      <PageHeader
        title={text.ai.title}
        actions={
          <Button variant="primary" onClick={() => (setActionFailed(false), setForm(EMPTY), setEditingId(null), setDialogOpen(true))}>
            {text.ai.add}
          </Button>
        }
      />
      {loadFailed && (
        <p role="alert" className="mb-4 text-danger">
          {text.ai.loadError}
        </p>
      )}
      {providers?.length === 0 && <p className="mb-6 text-ink-muted">{text.ai.empty}</p>}
      {providers && providers.length > 0 && (
        <ul role="list" aria-label={text.ai.title} className="mb-6 flex flex-col gap-3">
          {providers.map((p) => (
            <li
              key={p.id}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-surface p-4 ${p.is_active ? 'border-accent' : 'border-line'}`}
            >
              <div>
                <p className="font-semibold">
                  {p.name}
                  {p.is_active && (
                    <span className="ml-2 inline-block rounded-full bg-status-published px-2 py-0.5 text-sm font-medium text-status-published-ink">
                      {text.ai.inUse}
                    </span>
                  )}
                </p>
                <p className="text-sm text-ink-muted">
                  {p.model} · {p.base_url} · <span className="font-mono">{p.key_secret}</span>
                </p>
              </div>
              <div className="flex gap-2">
                {!p.is_active && (
                  <Button variant="secondary" aria-label={`${text.ai.activateShort} ${p.name}`} onClick={() => void act(() => setActiveAiProvider(client, p.id), text.ai.activated(p.name))}>
                    {text.ai.useThis}
                  </Button>
                )}
                <Button
                  variant="secondary"
                  aria-label={`${text.ai.edit} ${p.name}`}
                  onClick={() => {
                    setActionFailed(false)
                    setEditingId(p.id)
                    setForm({ name: p.name, base_url: p.base_url, model: p.model, key_secret: p.key_secret })
                    setDialogOpen(true)
                  }}
                >
                  {text.ai.edit}
                </Button>
                <Button
                  variant="danger-quiet"
                  aria-label={`${text.ai.delete} ${p.name}`}
                  onClick={() =>
                    void act(() => deleteAiProvider(client, p.id), text.ai.deleted(p.name)).then((ok) => {
                      if (ok && editingId === p.id) closeDialog()
                    })
                  }
                >
                  {text.ai.delete}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog title={editingId ? text.ai.editTitle(providers?.find((p) => p.id === editingId)?.name ?? form.name) : text.ai.addTitle} open={dialogOpen} onClose={closeDialog}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (!complete) return
            void act(() => saveAiProvider(client, editingId ? { ...form, id: editingId } : form), text.ai.saved).then((ok) => ok && closeDialog())
          }}
        >
          {field('name', text.ai.name)}
          {field('base_url', text.ai.baseUrl)}
          {field('model', text.ai.model)}
          {field('key_secret', text.ai.keySecret)}
          {urlInvalid && (
            <p role="alert" className="text-danger">
              {text.ai.baseUrlInvalid}
            </p>
          )}
          {secretInvalid && (
            <p role="alert" className="text-danger">
              {text.ai.keySecretInvalid}
            </p>
          )}
          {actionFailed && (
            <p role="alert" className="text-danger">
              {text.ai.actionError}
            </p>
          )}
          <div className="flex gap-3">
            <Button type="submit" variant="primary" disabled={!complete}>
              {text.ai.save}
            </Button>
            <Button variant="secondary" onClick={closeDialog}>
              {text.ai.cancel}
            </Button>
          </div>
        </form>
      </Dialog>
      <div className="rounded-xl border border-line bg-surface p-4">
        <p className="text-sm text-ink-muted">
          {text.ai.secretsNote} <code>{text.ai.secretsCommand}</code>
        </p>
        <p className="mt-2 text-sm text-ink-muted">{text.ai.sampleUrls}</p>
        <ul className="list-disc pl-5 font-mono text-sm text-ink-muted">
          {SAMPLE_URLS.map((url) => (
            <li key={url}>{url}</li>
          ))}
        </ul>
      </div>
    </>
  )
}

/** Cấu hình AI › Lượt dùng. */
export function AiUsagePage() {
  const auth = useAdminAuth()
  // A new limit reloads the bars
  const [saves, setSaves] = useState(0)
  if (auth.status !== 'ready') return null
  return (
    <>
      <PageHeader title={text.navAiUsage} />
      <div className="flex flex-col gap-6">
        <UsageToday key={saves} client={auth.client} />
        <DailyLimit client={auth.client} onSaved={() => setSaves((n) => n + 1)} />
      </div>
    </>
  )
}

type Usage = { limit: number; people: { id: string; name: string; used: number; kinds: [kind: string | null, calls: number][] }[]; lecture: number }

/** Each person's calls today against the daily limit, what they were for, and the learners' questions to the AI lecturer. */
function UsageToday({ client }: { client: SupabaseClient }) {
  const id = useId()
  const [usage, setUsage] = useState<Usage | 'failed'>()
  useEffect(() => {
    let cancelled = false
    Promise.all([getAiDailyLimit(client), getAiUsageToday(client), getLectureAskToday(client)]).then(
      ([limit, rows, lecture]) => !cancelled && setUsage({ limit, people: byPerson(rows), lecture }),
      () => !cancelled && setUsage('failed'),
    )
    return () => {
      cancelled = true
    }
  }, [client])

  return (
    <section aria-labelledby={`${id}-title`} className="rounded-xl border border-line bg-surface p-4">
      <h2 id={`${id}-title`} className="font-semibold">
        {text.ai.usageTitle}
      </h2>
      <p className="text-sm text-ink-muted">{text.ai.usageHint}</p>
      {usage === 'failed' ? (
        <p role="alert" className="mt-2 text-danger">
          {text.ai.usageLoadError}
        </p>
      ) : usage === undefined ? null : (
        <ul className="mt-3 flex flex-col gap-4">
          {usage.people.length === 0 && <li className="text-ink-muted">{text.ai.usageEmpty}</li>}
          {usage.people.map((person) => (
            <li key={person.id}>
              <UsageBar name={person.name} used={person.used} limit={usage.limit} />
              <p className="mt-1 text-sm text-ink-muted">
                {person.kinds.map(([kind, calls]) => `${kind === null ? text.ai.usageUnknown : (text.ai.usageKinds[kind] ?? kind)}: ${calls}`).join(' · ')}
              </p>
            </li>
          ))}
          <li className="border-t border-line pt-4">
            <UsageBar name={text.ai.usageLecture} label={text.ai.usageLecture} used={usage.lecture} limit={LECTURE_ASK_DAILY} />
          </li>
        </ul>
      )}
    </section>
  )
}

function UsageBar({ name, used, limit, label = text.ai.usageBar(name) }: { name: string; used: number; limit: number; label?: string }) {
  return (
    <>
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">{name}</span>
        <span className="text-sm">
          {text.ai.usageOf(used, limit)} <span className="text-ink-muted">({text.ai.usageLeft(Math.max(limit - used, 0))})</span>
        </span>
      </div>
      <ProgressBar value={Math.min(used, limit)} max={limit} label={label} />
    </>
  )
}

/** Rows by person, most used first; each person's tasks most used first. */
function byPerson(rows: readonly AiUsageRow[]): Usage['people'] {
  const people = new Map<string, Usage['people'][number]>()
  for (const row of rows) {
    const person = people.get(row.user_id) ?? { id: row.user_id, name: row.display_name || row.email || row.user_id, used: 0, kinds: [] }
    person.used += row.calls
    person.kinds.push([row.kind, row.calls])
    people.set(row.user_id, person)
  }
  for (const person of people.values()) person.kinds.sort((a, b) => b[1] - a[1])
  return [...people.values()].sort((a, b) => b.used - a.used)
}

/** Cấu hình AI › Tính năng cho học viên: what learners may use, each on or off. */
export function AiLearnersPage() {
  const auth = useAdminAuth()
  if (auth.status !== 'ready') return null
  const client = auth.client
  return (
    <>
      <PageHeader title={text.navAiLearners} />
      <div className="flex flex-col gap-6">
        <AiSwitch client={client} get={getLearnerInsights} set={setLearnerInsights} label={text.ai.insightsLabel} hint={text.ai.insightsHint} error={text.ai.insightsError} loadError={text.ai.insightsLoadError} />
        <AiSwitch client={client} get={getLectureAsk} set={setLectureAsk} label={text.ai.lectureAskLabel} hint={text.ai.lectureAskHint} error={text.ai.insightsError} loadError={text.ai.lectureAskLoadError} />
      </div>
    </>
  )
}

/** AI calls each teacher or admin may make per day; ai-fill reads it from ai_settings. */
function DailyLimit({ client, onSaved }: { client: SupabaseClient; onSaved: () => void }) {
  const id = useId()
  const toast = useToast()
  const [saved, setSaved] = useState<number | null>(null)
  const [value, setValue] = useState('')
  const [state, setState] = useState<'idle' | 'saving' | 'loadFailed'>('idle')

  useEffect(() => {
    let cancelled = false
    getAiDailyLimit(client).then(
      (limit) => {
        if (cancelled) return
        setSaved(limit)
        setValue(String(limit))
      },
      () => !cancelled && setState('loadFailed'),
    )
    return () => {
      cancelled = true
    }
  }, [client])

  const limit = Number(value)
  const valid = value.trim() !== '' && Number.isInteger(limit) && limit >= 0 && limit <= 10000
  const save = async () => {
    setState('saving')
    try {
      await setAiDailyLimit(client, limit)
      setSaved(limit)
      setState('idle')
      toast.success(text.ai.limitSaved)
      onSaved()
    } catch {
      setState('idle')
      toast.error(text.ai.limitError)
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="rounded-xl border border-line bg-surface p-4">
      <h2 id={`${id}-title`} className="font-semibold">
        {text.ai.limitTitle}
      </h2>
      {state === 'loadFailed' ? (
        <p role="alert" className="mt-2 text-danger">
          {text.ai.limitLoadError}
        </p>
      ) : (
        <form
          className="mt-3 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (valid && limit !== saved) void save()
          }}
        >
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-limit`} className="font-medium">
              {text.ai.limitLabel}
            </label>
            <input
              id={`${id}-limit`}
              type="number"
              min={0}
              max={10000}
              value={value}
              disabled={saved === null}
              onChange={(event) => setValue(event.target.value)}
              className="w-32 rounded-xl border border-line bg-surface px-3 py-2"
            />
          </div>
          <Button type="submit" variant="secondary" disabled={!valid || limit === saved || state === 'saving'}>
            {text.ai.limitSave}
          </Button>
        </form>
      )}
      <p className="mt-2 text-sm text-ink-muted">{text.ai.limitHint}</p>
    </section>
  )
}

type AiSwitchProps = {
  client: SupabaseClient
  get: (client: SupabaseClient) => Promise<boolean>
  set: (client: SupabaseClient, on: boolean) => Promise<void>
  label: string
  hint: string
  error: string
  loadError: string
}

/** A learner-facing AI feature on or off (a column of the ai_settings row). */
function AiSwitch({ client, get, set, label, hint, error, loadError }: AiSwitchProps) {
  const toast = useToast()
  const [on, setOn] = useState<boolean | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    get(client).then(
      (v) => !cancelled && setOn(v),
      () => !cancelled && setLoadFailed(true),
    )
    return () => {
      cancelled = true
    }
  }, [client, get])

  const change = async (next: boolean) => {
    try {
      await set(client, next)
      setOn(next)
    } catch {
      toast.error(error)
    }
  }

  return (
    <section className="rounded-xl border border-line bg-surface p-4">
      {loadFailed ? (
        <p role="alert" className="text-danger">
          {loadError}
        </p>
      ) : (
        <label className="flex items-center gap-2 font-medium">
          <input type="checkbox" checked={on === true} disabled={on === null} onChange={(event) => void change(event.target.checked)} />
          {label}
        </label>
      )}
      <p className="mt-2 text-sm text-ink-muted">{hint}</p>
    </section>
  )
}
