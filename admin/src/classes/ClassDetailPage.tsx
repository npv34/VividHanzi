import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { Button } from '../../../src/components/ui/Button.tsx'
import { PageHeader } from '../../../src/components/ui/PageHeader.tsx'
import { useAdminAuth } from '../auth/adminAuthContext.ts'
import { Dialog } from '../components/Dialog.tsx'
import { MoreMenu } from '../components/MoreMenu.tsx'
import { useToast } from '../components/toastContext.ts'
import { text } from '../text.ts'
import { ClassProgress } from './ClassProgress.tsx'
import { classErrorText } from './classError.ts'
import {
  addClassCourse,
  decideRequest,
  getRoster,
  inviteEmails,
  listClassCourses,
  listClasses,
  listPublishedCourses,
  parseEmails,
  removeClassCourse,
  removeMember,
  renameClass,
  setArchived,
  setJoinCode,
  type ClassCourse,
  type MemberStatus,
  type PublishedCourseOption,
  type RosterEntry,
  type TeacherClass,
} from './classesApi.ts'

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('vi-VN')

export function ClassDetailPage() {
  const { classId = '' } = useParams()
  const auth = useAdminAuth()
  const toast = useToast()
  const [klass, setKlass] = useState<TeacherClass | null>(null)
  const [roster, setRoster] = useState<RosterEntry[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading')
  const loaded = useRef(false)
  const busyRef = useRef(false) // sync guard: state would lag behind a fast double click
  const klassName = useRef('')
  const [reload, setReload] = useState(0)
  const [name, setName] = useState('')
  const [invites, setInvites] = useState('')
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)
  const [courses, setCourses] = useState<ClassCourse[]>([])
  const [published, setPublished] = useState<PublishedCourseOption[]>([])
  const [pick, setPick] = useState('')

  const client = auth.status === 'ready' ? auth.client : null
  useEffect(() => {
    if (!client) return
    let cancelled = false
    Promise.all([listClasses(client, true), getRoster(client, classId), listClassCourses(client, classId), listPublishedCourses(client)]).then(
      ([list, entries, attached, options]) => {
        if (cancelled) return
        const found = list.find((c) => c.id === classId)
        setKlass(found ?? null)
        setName(found?.name ?? '')
        klassName.current = found?.name ?? ''
        setRoster(entries)
        setCourses(attached)
        setPublished(options)
        loaded.current = true
        setState(found ? 'ready' : 'missing')
      },
      (error) => {
        if (cancelled) return
        // After an action the page stays as it was; only the first load is a page-level failure
        if (loaded.current) toast.error(text.classes.actionError(classErrorText(error)))
        else setState('failed')
      },
    )
    return () => {
      cancelled = true
    }
  }, [client, classId, reload, toast])

  // Runs one change, then reloads; a failure is shown as a toast with the database's message
  const act = useCallback(
    async (task: () => Promise<unknown>, done?: (result: unknown) => void) => {
      if (busyRef.current) return
      busyRef.current = true
      setBusy(true)
      try {
        const result = await task()
        done?.(result)
        setReload((n) => n + 1)
      } catch (error) {
        toast.error(text.classes.actionError(classErrorText(error)))
        setName(klassName.current)
      } finally {
        busyRef.current = false
        setBusy(false)
      }
    },
    [toast],
  )

  const back = <Link to="/classes" className="mb-4 inline-block text-accent-strong hover:underline">{text.classes.back}</Link>
  if (!client) return null
  if (state !== 'ready' || !klass) {
    return (
      <>
        {back}
        <p role={state === 'loading' ? 'status' : 'alert'}>{state === 'loading' ? text.loading : state === 'failed' ? text.classes.loadError : text.classes.notFound}</p>
      </>
    )
  }

  const archived = klass.archivedAt !== null
  const by = (status: MemberStatus) => roster.filter((r) => r.status === status)
  const save = () => {
    const next = name.trim()
    if (next && next !== klass.name) void act(() => renameClass(client, classId, next))
    else setName(klass.name)
  }
  const code = (enabled: boolean) =>
    act(() => setJoinCode(client, classId, enabled))
  const sendInvites = () => {
    const emails = parseEmails(invites)
    if (emails.length === 0) return
    void act(
      () => inviteEmails(client, classId, emails),
      (results) => {
        for (const r of results as Awaited<ReturnType<typeof inviteEmails>>) {
          const line = `${r.email}: ${text.classes.inviteResult[r.result]}`
          if (r.result === 'invalid') toast.error(line)
          else toast.success(line)
        }
        setInvites('')
      },
    )
  }

  const attachable = published.filter((p) => !courses.some((c) => c.contentId === p.contentId))
  const addCourse = () => {
    if (!pick) return
    void act(
      () => addClassCourse(client, classId, pick),
      () => {
        toast.success(text.classes.courseAdded)
        setPick('')
      },
    )
  }
  const coursesSection = (
    <section className="mb-6">
      <h2 className="mb-2 text-lg font-semibold">{text.classes.courses}</h2>
      {courses.length === 0 ? (
        <p className="text-ink-muted">{text.classes.coursesEmpty}</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {courses.map((c) => (
            <li key={c.contentId} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1 truncate">{c.title}</div>
              {!c.published && <span className="text-sm text-ink-muted">{text.classes.courseUnpublished}</span>}
              {!archived && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void act(() => removeClassCourse(client, classId, c.contentId), () => toast.success(text.classes.courseRemoved))}
                >
                  {text.classes.courseRemove}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!archived && attachable.length > 0 && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            {text.classes.coursePick}
            <select value={pick} onChange={(e) => setPick(e.target.value)} className="min-h-11 rounded-xl border border-line bg-surface px-3 py-2">
              <option value="" />
              {attachable.map((p) => (
                <option key={p.contentId} value={p.contentId}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
          <Button disabled={busy || !pick} onClick={addCourse}>
            {text.classes.courseAdd}
          </Button>
        </div>
      )}
    </section>
  )

  const person = (r: RosterEntry) => (
    <div className="min-w-0 flex-1">
      <div className="truncate">{r.email}</div>
      {r.displayName && <div className="text-sm text-ink-muted">{r.displayName}</div>}
    </div>
  )
  const section = (title: string, rows: RosterEntry[], actions: (r: RosterEntry) => ReactNode, extra?: (r: RosterEntry) => ReactNode) => (
    <section className="mb-6">
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-ink-muted">{text.classes.none}</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {rows.map((r) => (
            <li key={r.email} className="flex items-center gap-3 px-3 py-2">
              {person(r)}
              {extra?.(r)}
              <div className="flex gap-2">{actions(r)}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )

  return (
    <>
      {back}
      <PageHeader
        title={klass.name}
        actions={
          <MoreMenu label={text.classes.more}>
            <button type="button" role="menuitem" className="px-4 py-2 text-left hover:bg-paper" onClick={() => void act(() => setArchived(client, classId, !archived))}>
              {archived ? text.classes.reopen : text.classes.archive}
            </button>
          </MoreMenu>
        }
      />
      <label className="mb-6 flex max-w-md flex-col gap-1">
        {text.classes.nameLabel}
        <input
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="min-h-11 rounded-xl border border-line bg-surface px-3 py-2"
        />
      </label>
      {archived && <p className="mb-6 rounded-xl bg-paper p-3 text-ink-muted">{text.classArchived}</p>}
      {coursesSection}
      <ClassProgress client={client} classId={classId} courses={courses} />
      {!archived && (
        <>
          <section className="mb-6">
            <h2 className="mb-2 text-lg font-semibold">{text.classCode}</h2>
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-xl">{klass.joinCode ?? text.classes.codeOff}</span>
              {klass.joinCode && (
                <Button
                  variant="secondary"
                  onClick={() =>
                    void navigator.clipboard.writeText(klass.joinCode!).then(
                      () => toast.success(text.classes.copied),
                      () => toast.error(text.classes.copyFailed),
                    )
                  }
                >
                  {text.classes.copy}
                </Button>
              )}
              <Button variant="secondary" disabled={busy} onClick={() => void code(true)}>
                {text.classes.newCode}
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => void code(!klass.joinCode)}>
                {klass.joinCode ? text.classes.turnOff : text.classes.turnOn}
              </Button>
            </div>
          </section>
          {section(
            text.classPending,
            by('requested'),
            (r) => (
              <>
                <Button disabled={busy} onClick={() => void act(() => decideRequest(client, classId, r.email, true))}>{text.classes.approve}</Button>
                <Button variant="secondary" disabled={busy} onClick={() => void act(() => decideRequest(client, classId, r.email, false))}>
                  {text.classes.reject}
                </Button>
              </>
            ),
            (r) => <span className="text-sm text-ink-muted">{formatDate(r.createdAt)}</span>,
          )}
          <section className="mb-6 flex max-w-md flex-col gap-2">
            <label className="flex flex-col gap-1 text-lg font-semibold">
              {text.classInvite}
              <textarea
                value={invites}
                onChange={(e) => setInvites(e.target.value)}
                rows={4}
                className="rounded-xl border border-line bg-surface px-3 py-2 text-base font-normal"
              />
            </label>
            <p className="text-sm text-ink-muted">{text.classes.inviteHint}</p>
            <Button className="self-start" disabled={busy || parseEmails(invites).length === 0} onClick={sendInvites}>
              {text.classes.inviteSend}
            </Button>
          </section>
        </>
      )}
      {section(text.classMembers, by('member'), (r) => (
        <Button variant="danger-quiet" onClick={() => setRemoving(r.email)}>
          {text.classes.remove}
        </Button>
      ))}
      {section(text.classInvited, by('invited'), (r) => (
        <Button variant="secondary" disabled={busy} onClick={() => void act(() => removeMember(client, classId, r.email))}>
          {text.classes.withdraw}
        </Button>
      ))}
      <Dialog title={text.classes.removeTitle} open={removing !== null} onClose={() => setRemoving(null)}>
        <p className="mb-4">{removing && text.classes.removeConfirm(removing)}</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setRemoving(null)}>
            {text.classes.cancel}
          </Button>
          <Button
            variant="danger-quiet"
            disabled={busy}
            onClick={() => {
              const email = removing!
              setRemoving(null)
              void act(() => removeMember(client, classId, email))
            }}
          >
            {text.classes.remove}
          </Button>
        </div>
      </Dialog>
    </>
  )
}
