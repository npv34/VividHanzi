import { useEffect, useId, useState, type FormEvent } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { t, type MessageKey } from '../../../i18n/index.ts'
import { useAccount } from '../../account/accountContext.ts'
import { getSupabaseConfig, loadSupabaseClient } from '../../account/supabase.ts'
import { acceptInvite, ClassesError, joinByCode, leaveClass, normalizeCode, type ClassesErrorKind, type MyClass, type MyClassStatus } from '../classesApi.ts'
import { useMyClasses } from '../useMyClasses.ts'

const ERROR_TEXT: Record<ClassesErrorKind, MessageKey> = {
  invalid_code: 'classes.error.invalidCode',
  email_unconfirmed: 'classes.error.unconfirmed',
  own_class: 'classes.error.ownClass',
  class_archived: 'classes.error.archived',
  not_found: 'classes.error.notFound',
  network: 'classes.error.network',
  unknown: 'classes.error.unknown',
}

const GROUPS: { status: MyClassStatus; title: MessageKey }[] = [
  { status: 'invited', title: 'classes.invited' },
  { status: 'requested', title: 'classes.pending' },
  { status: 'member', title: 'classes.member' },
]

/** Join a class by code, answer invitations, leave. Hidden when no Supabase project is configured. */
export function ClassesCard() {
  const { enabled, loading, user } = useAccount()
  const { classes, error: loadError, loading: loadingClasses, reload } = useMyClasses()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<MessageKey | null>(null)
  const [error, setError] = useState<MessageKey | null>(null)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const codeId = useId()
  // The shared list may be old: opening this card shows a teacher's latest answer
  const [wasLoaded] = useState(!loading && !loadingClasses)
  useEffect(() => {
    if (wasLoaded) void reload()
  }, [wasLoaded, reload])

  if (!enabled || loading) return null

  if (!user) {
    return (
      <Card className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t('classes.title')}</h2>
        <p className="text-ink-muted">{t('classes.signInFirst')}</p>
      </Card>
    )
  }

  /** Runs one call, then refreshes the list; shows the error kind if it fails. */
  const run = async (action: (client: Awaited<ReturnType<typeof loadSupabaseClient>>) => Promise<unknown>) => {
    const config = getSupabaseConfig()
    if (!config) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      await action(await loadSupabaseClient(config))
      setConfirmingId(null)
      await reload()
    } catch (e) {
      setError(ERROR_TEXT[e instanceof ClassesError ? e.kind : 'unknown'])
    } finally {
      setBusy(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (code.trim() === '') return
    void run(async (client) => {
      const outcome = await joinByCode(client, normalizeCode(code))
      setCode('')
      if (outcome === 'member') return setResult('classes.joined')
      if (outcome === 'requested') return setResult('classes.requested')
      // 'already' covers a member, a pending request and a stale email: say only what the list shows
      const list = (await reload()) ?? []
      const requested = list.some((c) => c.status === 'requested')
      const member = list.some((c) => c.status === 'member')
      setResult(requested && !member ? 'classes.requested' : member && !requested ? 'classes.joined' : 'classes.already')
    })
  }

  const actions = (c: MyClass) => {
    const leave = (label: MessageKey, variant?: 'secondary') => (
      <Button variant={variant} disabled={busy} onClick={() => void run((client) => leaveClass(client, c.classId))}>
        {t(label)}
      </Button>
    )
    // closed class: nothing to accept or wait for, only a way out
    if (c.archived && c.status !== 'member') return leave(c.status === 'invited' ? 'classes.decline' : 'classes.cancel', 'secondary')
    if (c.status === 'invited') {
      return (
        <>
          <Button disabled={busy} onClick={() => void run((client) => acceptInvite(client, c.classId))}>
            {t('classes.accept')}
          </Button>
          {leave('classes.decline', 'secondary')}
        </>
      )
    }
    if (c.status === 'requested') return leave('classes.cancel', 'secondary')
    if (confirmingId !== c.classId) {
      return (
        <Button variant="secondary" disabled={busy} onClick={() => setConfirmingId(c.classId)}>
          {t('classes.leave')}
        </Button>
      )
    }
    return (
      <>
        <span className="self-center">{t('classes.leaveConfirm')}</span>
        {leave('classes.leave')}
        <Button variant="secondary" onClick={() => setConfirmingId(null)}>
          {t('classes.keep')}
        </Button>
      </>
    )
  }

  return (
    <Card className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">{t('classes.title')}</h2>
      <form onSubmit={submit} className="flex flex-col gap-1.5">
        <label htmlFor={codeId} className="font-medium">
          {t('classes.codeLabel')}
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id={codeId}
            value={code}
            autoCapitalize="characters"
            autoComplete="off"
            onChange={(event) => setCode(event.target.value)}
            className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-4 py-2.5"
          />
          <Button type="submit" disabled={busy || code.trim() === ''}>
            {t('classes.join')}
          </Button>
        </div>
        {result && (
          <p role="status" className="text-sm text-success">
            {t(result)}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {t(error)}
          </p>
        )}
      </form>
      {loadError && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-danger">
            {t(ERROR_TEXT[loadError])}
          </p>
          <Button variant="secondary" onClick={() => void reload()}>
            {t('classes.retry')}
          </Button>
        </div>
      )}
      {GROUPS.map(({ status, title }) => {
        const rows = classes.filter((c) => c.status === status)
        if (rows.length === 0) return null
        return (
          <section key={status} className="flex flex-col gap-2">
            <h3 className="font-medium">{t(title)}</h3>
            <ul className="flex flex-col gap-3">
              {rows.map((c) => (
                <li key={c.classId} className="flex flex-col gap-2">
                  <div>
                    <p className="font-medium">{c.name}</p>
                    <p className="text-sm text-ink-muted">{t('classes.teacher', { name: c.teacherName })}</p>
                    {c.archived && c.status !== 'member' && <p className="text-sm text-ink-muted">{t('classes.error.archived')}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">{actions(c)}</div>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </Card>
  )
}
