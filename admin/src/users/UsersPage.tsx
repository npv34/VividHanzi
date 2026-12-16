import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ButtonLink } from '../../../src/components/ui/ButtonLink.tsx'
import { Button } from '../../../src/components/ui/Button.tsx'
import { PageHeader } from '../../../src/components/ui/PageHeader.tsx'
import { useAdminAuth } from '../auth/adminAuthContext.ts'
import { isRole, type Role } from '../auth/roles.ts'
import { Pagination } from '../components/Pagination.tsx'
import { usePages } from '../components/pagination.ts'
import { useToast } from '../components/toastContext.ts'
import { text } from '../text.ts'
import { isBanned, listUsers, setUserBanned, setUserRole, type AdminUser } from './usersApi.ts'

const ROLE_OPTIONS: readonly Role[] = ['user', 'teacher', 'admin']
const ROLE_TONES: Record<Role, string> = {
  admin: 'bg-role-admin text-role-admin-ink',
  teacher: 'bg-role-teacher text-role-teacher-ink',
  user: 'bg-role-user text-role-user-ink',
}
type Filter = 'all' | Role | 'banned'
const FILTERS: readonly Filter[] = ['all', 'admin', 'teacher', 'user', 'banned']
const SEARCH_DELAY_MS = 300

const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('vi-VN') : '—')

export function UsersPage() {
  const auth = useAdminAuth()
  const toast = useToast()
  const [input, setInput] = useState('')
  const [search, setSearch] = useState('')
  const [users, setUsers] = useState<AdminUser[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [reload, setReload] = useState(0)
  const [filter, setFilter] = useState<Filter>('all')
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => {
    const timer = setTimeout(() => setSearch(input.trim()), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [input])

  const client = auth.status === 'ready' ? auth.client : null
  useEffect(() => {
    if (!client) return
    let cancelled = false
    listUsers(client, search).then(
      (list) => {
        if (cancelled) return
        setUsers(list)
        setLoadFailed(false)
      },
      () => {
        if (!cancelled) setLoadFailed(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [client, search, reload])

  const changeRole = useCallback(
    async (user: AdminUser, role: Role) => {
      if (!client) return
      setUsers((list) => list && list.map((u) => (u.id === user.id ? { ...u, role } : u)))
      setPending((ids) => new Set(ids).add(user.id))
      try {
        await setUserRole(client, user.id, role)
        toast.success(text.users.roleChanged(user.email))
      } catch (error) {
        setUsers((list) => list && list.map((u) => (u.id === user.id ? { ...u, role: user.role } : u)))
        toast.error(text.users.roleError(error instanceof Error ? error.message : ''))
      } finally {
        setPending((ids) => {
          const next = new Set(ids)
          next.delete(user.id)
          return next
        })
      }
    },
    [client, toast],
  )

  const changeBan = useCallback(
    async (user: AdminUser, banned: boolean) => {
      if (!client) return
      setPending((ids) => new Set(ids).add(user.id))
      try {
        await setUserBanned(client, user.id, banned)
        toast.success(banned ? text.users.userBanned(user.email) : text.users.userUnbanned(user.email))
        setReload((n) => n + 1)
      } catch (error) {
        const message = error instanceof Error ? error.message : ''
        toast.error(message === 'cannot_ban_admin' ? text.users.cannotBanAdmin : text.users.banActionError(message))
      } finally {
        setPending((ids) => {
          const next = new Set(ids)
          next.delete(user.id)
          return next
        })
      }
    },
    [client, toast],
  )

  const now = new Date()
  const shown =
    users &&
    users.filter((u) => (filter === 'all' ? true : filter === 'banned' ? isBanned(u, now) : u.role === filter))
  const paged = usePages(shown ?? [])

  if (auth.status !== 'ready') return null

  return (
    <>
      <PageHeader
        title={text.navUsers}
        actions={shown && <p className="text-ink-muted">{text.users.count(shown.length)}</p>}
      />
      {/* Search and filters on one row; they wrap on a narrow screen */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={input}
          onChange={(event) => {
            setInput(event.target.value)
            paged.restart()
          }}
          placeholder={text.users.searchPlaceholder}
          aria-label={text.users.searchPlaceholder}
          className="min-h-11 w-full max-w-sm flex-1 rounded-xl border border-line bg-surface px-3 py-2"
        />
        <div role="group" aria-label={text.users.filterLabel} className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <Button key={f} variant="secondary" className={filter === f ? 'border-accent! bg-accent-soft!' : ''} aria-pressed={filter === f} onClick={() => { setFilter(f); paged.restart() }}>
              {text.users.filters[f]}
            </Button>
          ))}
        </div>
      </div>
      {loadFailed && (
        <div className="mb-4 flex items-center gap-3">
          <p role="alert" className="text-danger">
            {text.users.loadError}
          </p>
          <Button variant="secondary" onClick={() => setReload((n) => n + 1)}>{text.retry}</Button>
        </div>
      )}
      {shown && (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-line text-sm text-ink-muted">
                {text.users.columns.map((header) => (
                  <th key={header} scope="col" className="px-3 py-2 font-medium">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {paged.shown.map((user) => {
                const banned = isBanned(user, now)
                const mine = user.id === auth.userId
                return (
                  <tr key={user.id}>
                    <td className="px-3 py-2">
                      <div className="font-semibold">
                        {user.displayName ?? '—'} {mine && <span className="font-normal text-ink-muted">{text.users.you}</span>}
                      </div>
                      <div className="text-sm text-ink-muted">
                        <Link to={`/users/${user.id}`} className="text-accent-strong hover:underline">
                          {user.email}
                        </Link>{' '}
                        · {text.users.created(formatDate(user.createdAt))}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <select
                        aria-label={text.users.roleOf(user.email)}
                        value={user.role}
                        disabled={mine || pending.has(user.id)}
                        onChange={(event) => {
                          const role = event.target.value
                          if (isRole(role)) void changeRole(user, role)
                        }}
                        className={`rounded-lg border border-line px-2 py-1 disabled:opacity-60 ${ROLE_TONES[user.role]}`}
                      >
                        {ROLE_OPTIONS.map((role) => (
                          <option key={role} value={role}>
                            {text.roleNames[role]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2 tabular-nums">{formatDate(user.lastSyncedAt)}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-sm font-medium ${banned ? 'bg-status-changes text-status-changes-ink' : 'bg-status-published text-status-published-ink'}`}
                      >
                        {banned ? text.users.banned : text.users.active}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex gap-2">
                        <ButtonLink to={`/users/${user.id}`} variant="secondary" aria-label={text.users.view(user.email)}>
                          {text.users.viewButton}
                        </ButtonLink>
                        {/* The server refuses to ban an admin: change the role first */}
                        {!mine && (banned || user.role !== 'admin') && (
                          <Button
                            variant={banned ? 'secondary' : 'danger-quiet'}
                            disabled={pending.has(user.id)}
                            onClick={() => void changeBan(user, !banned)}
                          >
                            {banned ? text.users.unban : text.users.ban}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination {...paged.pager} />
      <p className="mt-4 text-sm text-ink-muted">{text.users.banNote}</p>
    </>
  )
}
