import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { Button } from '../../../src/components/ui/Button.tsx'
import { ButtonLink } from '../../../src/components/ui/ButtonLink.tsx'
import { PageHeader } from '../../../src/components/ui/PageHeader.tsx'
import type { ContentKind, ContentStatus } from '../../../src/features/content/types.ts'
import { aiErrorMessage, callContentReview } from '../ai/aiApi.ts'
import { packCalls, planRow, rowLabel, runContentReview } from '../ai/contentReview.ts'
import { loadReviews, saveReviews, type ReviewLabel, type StoredReview } from '../ai/grammarReview.ts'
import type { ReviewUnit } from '../../../supabase/functions/ai-fill/contentReview.ts'
import { isRunning, type ReviewRun } from '../ai/reviewRun.ts'
import { useAdminAuth } from '../auth/adminAuthContext.ts'
import { Dialog } from '../components/Dialog.tsx'
import { Pagination } from '../components/Pagination.tsx'
import { usePages } from '../components/pagination.ts'
import { useToast } from '../components/toastContext.ts'
import { text } from '../text.ts'
import { BulkSubmitDialog } from './BulkSubmitDialog.tsx'
import { contentTitle, listContent, listStaffNames, type ContentRow } from './contentApi.ts'
import { CreateMenu } from './CreateMenu.tsx'
import { ReviewProgressDialog } from './ReviewProgressDialog.tsx'
import { SendBackDialog } from './SendBackDialog.tsx'
import { StatusBadge } from './StatusBadge.tsx'
import { isRecord } from '../../../src/lib/guards.ts'
import { getLanguagePack, isLanguageCode, LANGUAGE_CODES, type LanguageCode } from '../../../src/languages/index.ts'

/** A course draft's language; unset (and unreadable) is Chinese, like courseLanguage. */
const rowLanguage = (row: ContentRow): LanguageCode => {
  const language = isRecord(row.draft) ? row.draft.language : undefined
  return isLanguageCode(language) ? language : 'zh'
}

const STATUSES: ContentStatus[] = ['draft', 'in_review', 'changes_requested', 'published', 'archived']
/** A run of more calls than this asks first. */
const CONFIRM_CALLS = 30
const KINDS: ContentKind[] = ['course', 'topic_set', 'grammar', 'reading']

/** The create link of a page that lists one kind. */
const NEW_LABEL: Record<ContentKind, string> = {
  course: text.newCourse,
  topic_set: text.newTopicSet,
  grammar: text.newGrammar,
  reading: text.newReading,
}

const asStatus = (value: string | null) => STATUSES.find((s) => s === value)
const asKind = (value: string | null) => KINDS.find((k) => k === value)

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('vi-VN')

/** Lower case, without Vietnamese accents: "Đồ ăn" matches "do an". */
const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()

interface Loaded {
  /** The filters the rows were loaded for: rows of other filters are never shown. */
  key: string
  rows: ContentRow[]
  names: Map<string, string>
}

/**
 * Content list. `kind` or `status` given: that filter is fixed by the page
 * (sidebar pages such as /courses or /review-queue) and the address can't change it.
 */
export function ContentListPage({ kind: fixedKind, status: fixedStatus, title = text.navContent }: { kind?: ContentKind; status?: ContentStatus; title?: string } = {}) {
  const auth = useAdminAuth()
  const id = useId()
  const [params, setParams] = useSearchParams()
  const { pathname } = useLocation()
  const status = fixedStatus ?? asStatus(params.get('status'))
  const kind = fixedKind ?? asKind(params.get('kind'))
  const author = params.get('author') ?? ''
  const language = params.get('language') ?? ''
  const [search, setSearch] = useState('')
  const key = `${kind ?? ''}|${status ?? ''}`
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [reload, setReload] = useState(0)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkOpen, setBulkOpen] = useState(false)
  const toast = useToast()
  const [reviews, setReviews] = useState<Record<string, StoredReview>>(() => loadReviews())
  // Kept after the run ends, so its details can still be read
  const [run, setRun] = useState<ReviewRun | null>(null)
  const [runOpen, setRunOpen] = useState(false)
  const reviewing = isRunning(run)
  const [confirmCalls, setConfirmCalls] = useState<number | null>(null)
  const [sendingBack, setSendingBack] = useState<{ row: ContentRow; issues: string[] } | null>(null)
  const stopReview = useRef<AbortController | null>(null)
  // Leaving the page stops the review: no more paid calls nobody will see
  useEffect(() => () => stopReview.current?.abort(), [])

  const client = auth.status === 'ready' ? auth.client : null
  useEffect(() => {
    if (!client) return
    let cancelled = false
    Promise.all([
      listContent(client, { kind, status }),
      listStaffNames(client).catch(() => new Map<string, string>()),
    ]).then(
      ([rows, names]) => {
        if (cancelled) return
        setLoaded({ key, rows, names })
        setLoadFailed(false)
      },
      () => {
        if (!cancelled) setLoadFailed(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [client, kind, status, key, reload])

  const current = loaded?.key === key ? loaded : null
  const query = fold(search.trim())
  const rows = (current?.rows ?? []).filter(
    (row) =>
      (author === '' || row.authorId === author) &&
      // The language filter is the course list's own: switching to all kinds drops it
      (language === '' || kind !== 'course' || row.kind !== 'course' || rowLanguage(row) === language) &&
      (query === '' || fold(contentTitle(row.kind, row.draft)).includes(query) || fold(row.slug).includes(query)),
  )
  const paged = usePages(rows)

  if (auth.status !== 'ready') return null

  const filterLink = (next: { kind?: ContentKind; status?: ContentStatus }) => {
    const query = new URLSearchParams()
    if (next.kind && !fixedKind) query.set('kind', next.kind)
    if (next.status) query.set('status', next.status)
    if (author) query.set('author', author)
    const qs = query.toString()
    return qs ? `${pathname}?${qs}` : pathname
  }

  const setParam = (name: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    next.delete('page')
    setParams(next, { replace: true })
  }
  const setAuthor = (value: string) => setParam('author', value)

  // Grammar page: drafts the user may send for review. Review queue: every row, to publish
  const publish = status === 'in_review' && !!fixedStatus
  const canBulk = publish || (kind === 'grammar' && !!fixedKind)
  const pickable = publish ? rows : canBulk ? rows.filter((row) => (row.status === 'draft' || row.status === 'changes_requested') && (auth.role === 'admin' || row.authorId === auth.userId)) : []
  const chosen = pickable.filter((row) => selected.has(row.id))
  // Review queue, admins: AI reads every row shown and flags the ones to look at
  const reviewable = publish && auth.role === 'admin' ? rows : []
  const plans = new Map(reviewable.map((row) => [row.id, planRow(row)]))
  // A part AI cannot read whole is flagged at once, whatever was stored before
  const labels = new Map<string, ReviewLabel>(
    reviewable.map((row) => [row.id, rowLabel(row, reviews, plans.get(row.id))]),
  )
  const pendingRows = reviewable.filter((row) => labels.get(row.id)?.state === 'pending')
  const okRows = reviewable.filter((row) => labels.get(row.id)?.state === 'ok')
  const flaggedCount = reviewable.filter((row) => labels.get(row.id)?.state === 'flagged').length
  const callCount = packCalls(pendingRows.map((row) => plans.get(row.id)!)).length
  const startReview = async () => {
    if (!client || reviewing || pendingRows.length === 0) return
    const controller = new AbortController()
    stopReview.current = controller
    setRun({
      rows: pendingRows.map((row) => ({ title: contentTitle(row.kind, row.draft), plan: plans.get(row.id)! })),
      done: 0, total: callCount, reading: [], results: {}, state: 'running',
    })
    setRunOpen(true)
    const read = async (units: ReviewUnit[]) => {
      setRun((prev) => prev && { ...prev, reading: units.map((u) => u.id) })
      const reply = await callContentReview(client, units)
      const found = Object.fromEntries(units.map((u) => [u.id, reply.find((r) => r.id === u.id) ?? null]))
      setRun((prev) => prev && { ...prev, reading: [], results: { ...prev.results, ...found } })
      return reply
    }
    const { error } = await runContentReview(pendingRows, read, {
      signal: controller.signal,
      onBatch: (batch, done) => {
        // Saved here, not in a state updater: the results are paid for even if the page is gone
        const next = { ...loadReviews(), ...batch }
        saveReviews(next)
        setReviews(next)
        setRun((prev) => prev && { ...prev, done })
      },
    })
    if (error) toast.error(aiErrorMessage(error))
    const stopped = controller.signal.aborted
    setRun((prev) => prev && { ...prev, reading: [], state: error ? 'failed' : stopped && prev.done < prev.total ? 'stopped' : 'finished', ...(error ? { message: aiErrorMessage(error) } : {}) })
    stopReview.current = null
  }
  const toggle = (rowId: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (!next.delete(rowId)) next.add(rowId)
      return next
    })
  const authors = [...(current?.names ?? [])].sort(([, a], [, b]) => a.localeCompare(b, 'vi'))

  return (
    <>
      <PageHeader
        title={title}
        actions={
          fixedKind ? (
            <ButtonLink to={`/content/new?kind=${fixedKind}`}>
              <span aria-hidden="true">+</span> {NEW_LABEL[fixedKind]}
            </ButtonLink>
          ) : (
            <CreateMenu />
          )
        }
      />
      {!fixedStatus && (
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {STATUSES.map((s) => (
          <Link
            key={s}
            to={filterLink({ kind, status: s === status ? undefined : s })}
            aria-current={s === status ? 'true' : undefined}
            className={`rounded-full border border-line px-3 py-1 text-sm ${s === status ? 'bg-accent-soft text-accent-strong' : ''}`}
          >
            {text.statusNames[s]}
          </Link>
        ))}
      </div>
      )}
      {loadFailed && (
        <div className="mb-4 flex items-center gap-3">
          <p role="alert" className="text-danger">
            {text.contentLoadError}
          </p>
          <Button variant="secondary" onClick={() => setReload((n) => n + 1)}>
            {text.retry}
          </Button>
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex min-w-60 flex-1 flex-col gap-1">
          <label htmlFor={`${id}-search`} className="text-sm font-medium">
            {text.contentSearch}
          </label>
          <input
            id={`${id}-search`}
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              paged.restart()
            }}
            autoComplete="off"
            className="rounded-xl border border-line bg-surface px-3 py-2"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-author`} className="text-sm font-medium">
            {text.contentAuthor}
          </label>
          <select
            id={`${id}-author`}
            value={author}
            onChange={(event) => setAuthor(event.target.value)}
            className="rounded-xl border border-line bg-surface px-3 py-2"
          >
            <option value="">{text.contentAllAuthors}</option>
            {authors.map(([authorId, name]) => (
              <option key={authorId} value={authorId}>
                {name}
              </option>
            ))}
            {/* An author from the address that the names don't list still shows as chosen */}
            {author !== '' && current && !current.names.has(author) && <option value={author}>{author}</option>}
          </select>
        </div>
        {kind === 'course' && (
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-language`} className="text-sm font-medium">
              {text.contentLanguage}
            </label>
            <select
              id={`${id}-language`}
              value={language}
              onChange={(event) => setParam('language', event.target.value)}
              className="rounded-xl border border-line bg-surface px-3 py-2"
            >
              <option value="">{text.contentAllLanguages}</option>
              {LANGUAGE_CODES.map((code) => (
                <option key={code} value={code}>
                  {getLanguagePack(code).name.vi}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {!current && !loadFailed && (
        <p role="status" className="text-ink-muted">
          {text.loading}
        </p>
      )}
      {reviewable.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {run && reviewing ? (
            <span role="status">{text.aiReview.progress(run.done, run.total)}</span>
          ) : (
            <Button variant="secondary" disabled={pendingRows.length === 0} onClick={() => (callCount > CONFIRM_CALLS ? setConfirmCalls(callCount) : void startReview())}>
              {text.aiReview.run(pendingRows.length, callCount)}
            </Button>
          )}
          {run && (
            <Button variant="secondary" onClick={() => setRunOpen(true)}>
              {text.aiReview.showRun}
            </Button>
          )}
          <span className="text-sm text-ink-muted">{text.aiReview.summary(reviewable.length - pendingRows.length, reviewable.length, flaggedCount)}</span>
          {okRows.length > 0 && (
            <Button variant="secondary" onClick={() => setSelected(new Set(okRows.map((row) => row.id)))}>
              {text.aiReview.selectOk(okRows.length)}
            </Button>
          )}
        </div>
      )}
      {canBulk && pickable.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => setSelected(new Set(pickable.map((row) => row.id)))}>
            {publish ? text.bulk.selectEvery : text.bulk.selectAll}
          </Button>
          {chosen.length > 0 && (
            <>
              <Button onClick={() => setBulkOpen(true)}>{publish ? text.bulk.publishButton(chosen.length) : text.bulk.submitButton(chosen.length)}</Button>
              <Button variant="secondary" onClick={() => setSelected(new Set())}>
                {text.bulk.clear}
              </Button>
            </>
          )}
        </div>
      )}
      {current && current.rows.length === 0 && <p className="text-ink-muted">{text.contentEmpty}</p>}
      {current && current.rows.length > 0 && rows.length === 0 && <p className="text-ink-muted">{text.contentNoMatch}</p>}
      {current && rows.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-line bg-paper text-sm text-ink-muted">
                {text.contentColumns.map((header) => (
                  <th key={header} scope="col" className="px-4 py-2 font-medium">
                    {header}
                  </th>
                ))}
                <th scope="col" className="px-4 py-2">
                  <span className="sr-only">{text.contentActions}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {paged.shown.map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-2">
                    {pickable.includes(row) && (
                      <input
                        type="checkbox"
                        className="mr-2 align-middle"
                        aria-label={text.bulk.select(contentTitle(row.kind, row.draft))}
                        checked={selected.has(row.id)}
                        onChange={() => toggle(row.id)}
                      />
                    )}
                    <Link to={`/content/${row.id}`} className="font-medium text-ink hover:text-accent-strong hover:underline">
                      {contentTitle(row.kind, row.draft)}
                    </Link>
                    <span className="block text-sm text-ink-muted">{row.slug}</span>
                    {labels.has(row.id) && <ReviewBadge label={labels.get(row.id)!} onSendBack={(issues) => setSendingBack({ row, issues })} />}
                  </td>
                  <td className="px-4 py-2">
                    {text.kindNames[row.kind]}
                    {row.kind === 'course' && ` · ${getLanguagePack(rowLanguage(row)).name.vi}`}
                  </td>
                  <td className="px-4 py-2">
                    <StatusBadge status={row.status} />
                  </td>
                  <td className="px-4 py-2">{(row.authorId && current.names.get(row.authorId)) || '—'}</td>
                  <td className="px-4 py-2 tabular-nums">{formatDate(row.updatedAt)}</td>
                  <td className="px-4 py-2 text-right">
                    <ButtonLink
                      to={`/content/${row.id}`}
                      variant="secondary"
                      aria-label={text.openContent(contentTitle(row.kind, row.draft))}
                      className="px-3 py-1.5 text-sm"
                    >
                      {text.open}
                    </ButtonLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination {...paged.pager} />
      <Dialog title={text.aiReview.confirmTitle} open={confirmCalls !== null} onClose={() => setConfirmCalls(null)}>
        <div className="flex flex-col gap-3">
          <p>{text.aiReview.confirmBody(confirmCalls ?? 0)}</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmCalls(null)}>
              {text.bulk.cancel}
            </Button>
            <Button
              onClick={() => {
                setConfirmCalls(null)
                void startReview()
              }}
            >
              {text.aiReview.confirmRun}
            </Button>
          </div>
        </div>
      </Dialog>
      {run && (
        <ReviewProgressDialog
          run={run}
          open={runOpen}
          onClose={() => setRunOpen(false)}
          onStop={() => {
            stopReview.current?.abort()
            setRun((prev) => prev && { ...prev, state: 'stopping' })
          }}
        />
      )}
      {sendingBack && client && (
        <SendBackDialog
          client={client}
          row={sendingBack.row}
          issues={sendingBack.issues}
          onClose={() => setSendingBack(null)}
          onDone={() => setReload((n) => n + 1)}
        />
      )}
      {bulkOpen && client && (
        <BulkSubmitDialog
          client={client}
          rows={chosen}
          publish={publish}
          onClose={() => setBulkOpen(false)}
          onDone={() => {
            setSelected(new Set())
            setReload((n) => n + 1)
          }}
        />
      )}
    </>
  )
}

function ReviewBadge({ label, onSendBack }: { label: ReviewLabel; onSendBack: (issues: string[]) => void }) {
  if (label.state === 'ok') {
    return (
      <span className="mt-1 block text-sm text-success">
        <span aria-hidden="true">✓ </span>
        <span>{text.aiReview.ok}</span>
      </span>
    )
  }
  if (label.state === 'pending') {
    return (
      <span className="mt-1 block text-sm text-ink-muted">
        <span aria-hidden="true">· </span>
        <span>{text.aiReview.pending}</span>
      </span>
    )
  }
  return (
    <div className="mt-1 text-sm text-danger">
      <span aria-hidden="true">⚠ </span>
      <span>{text.aiReview.flagged}</span>
      <ul className="ml-5 list-disc">
        {label.issues.map((issue, i) => (
          <li key={i}>{issue}</li>
        ))}
      </ul>
      <Button variant="secondary" className="mt-1 px-3 py-1 text-sm" onClick={() => onSendBack(label.issues)}>
        {text.aiReview.sendBack}
      </Button>
    </div>
  )
}
