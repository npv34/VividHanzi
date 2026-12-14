import { useEffect, useId, useState } from 'react'
import { Link, useParams } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Button } from '../../../src/components/ui/Button.tsx'
import { PageHeader } from '../../../src/components/ui/PageHeader.tsx'
import type { ContentStatus } from '../../../src/features/content/types.ts'
import { useDictionary, useLoadItems } from '../../../src/features/dictionary/dictionaryContext.ts'
import { getStudyItem } from '../../../src/features/dictionary/studyItem.ts'
import { rowLabel, sendBackNote } from '../ai/contentReview.ts'
import { loadReviews } from '../ai/grammarReview.ts'
import { useAdminAuth } from '../auth/adminAuthContext.ts'
import { useToast } from '../components/toastContext.ts'
import { text } from '../text.ts'
import {
  contentTitle,
  getContent,
  listStaffNames,
  publishContent,
  requestChanges,
  restoreRevision,
  unpublishContent,
  type ContentRow,
  type PublishedVersion,
  type Revision,
} from './contentApi.ts'
import { toFailure } from './contentFailure.ts'
import { getKindAdapter, type ContentKindAdapter } from './kinds.tsx'
import { StatusBadge } from './StatusBadge.tsx'

/** Statuses `publish_content` accepts. */
const PUBLISHABLE: ContentStatus[] = ['draft', 'in_review', 'changes_requested']

const formatDateTime = (iso: string) => new Date(iso).toLocaleString('vi-VN')

interface ReviewData {
  row: ContentRow
  published: PublishedVersion | null
  revisions: Revision[]
  /** Staff names by user id, for "published by"; empty if they could not be read. */
  names: Map<string, string>
}

type Loaded = { state: 'loading' } | { state: 'error' } | { state: 'missing' } | { state: 'ready'; data: ReviewData }

/** `/content/:id/review` (admins only): compare the draft with the published version, publish it or send it back. */
export function ReviewPage() {
  const auth = useAdminAuth()
  const { id = '' } = useParams()
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' })
  const [loadCount, setLoadCount] = useState(0)
  const toast = useToast()
  const client = auth.status === 'ready' ? auth.client : null

  useEffect(() => {
    if (!client) return
    let cancelled = false
    Promise.all([getContent(client, id), listStaffNames(client).catch(() => new Map<string, string>())]).then(
      ([result, names]) => !cancelled && setLoaded(result ? { state: 'ready', data: { ...result, names } } : { state: 'missing' }),
      () => !cancelled && setLoaded({ state: 'error' }),
    )
    return () => {
      cancelled = true
    }
  }, [client, id, loadCount])

  if (!client) return null

  // Never show the old row while the new one loads: its updatedAt is stale
  const reload = () => {
    setLoaded({ state: 'loading' })
    setLoadCount((n) => n + 1)
  }

  const body = () => {
    switch (loaded.state) {
      case 'loading':
        return (
          <p role="status" className="text-ink-muted">
            {text.loading}
          </p>
        )
      case 'error':
        return (
          <div className="flex items-center gap-3">
            <p role="alert" className="text-danger">
              {text.topicSet.loadError}
            </p>
            <Button onClick={reload}>{text.retry}</Button>
          </div>
        )
      case 'missing':
        return <p className="text-ink-muted">{text.topicSet.notFound}</p>
      case 'ready': {
        const adapter = getKindAdapter(loaded.data.row.kind)
        if (!adapter) return <p className="text-ink-muted">{text.review.unsupportedKind}</p>
        return (
          <ContentReview
            key={loadCount}
            adapter={adapter}
            client={client}
            data={loaded.data}
            onDone={(message) => (toast.success(message), reload())}
            onReload={reload}
          />
        )
      }
    }
  }

  return body()
}

type ContentReviewProps = {
  adapter: ContentKindAdapter<unknown>
  client: SupabaseClient
  data: ReviewData
  /** After an action succeeded: show `message` and reload everything. */
  onDone: (message: string) => void
  onReload: () => void
}

function ContentReview({ adapter, client, data, onDone, onReload }: ContentReviewProps) {
  const id = useId()
  const toast = useToast()
  const { row, published, revisions, names } = data
  const dictionary = useDictionary()
  const draft = adapter.parse(row.draft) ?? adapter.empty()
  const live = published ? adapter.parse(published.data) : null
  // Validation needs the dictionary items the draft uses
  const entries = useLoadItems(adapter.itemIds(draft))
  const [busy, setBusy] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [note, setNote] = useState(() => {
    const label = rowLabel(row, loadReviews())
    return label.state === 'flagged' ? sendBackNote(label.issues) : ''
  })
  const [confirmUnpublish, setConfirmUnpublish] = useState(false)
  const [confirmRestore, setConfirmRestore] = useState<number | null>(null)

  const { errors } = adapter.validate(draft, (itemId) => getStudyItem(dictionary, itemId) !== undefined)
  const changes = adapter.diff(live, draft)
  const statusOk = PUBLISHABLE.includes(row.status)
  const sourceOk = row.sourceConfirmed && row.source.trim() !== ''
  const canPublish = !busy && entries === 'ready' && errors.length === 0 && statusOk && sourceOk

  const run = async (action: () => Promise<unknown>, message: string) => {
    setBusy(true)
    setConflict(false)
    try {
      await action()
      onDone(message)
    } catch (error) {
      const failed = toFailure(error)
      if (failed.kind === 'conflict') setConflict(true)
      else toast.error(failed.message)
      setBusy(false)
    }
  }

  // `row.updatedAt` goes back to the server exactly as it came
  const publish = () => run(() => publishContent(client, row), text.review.published)
  const sendBack = () => run(() => requestChanges(client, row.id, note.trim()), text.review.changesRequested)
  const unpublish = () => run(() => unpublishContent(client, row.id), text.review.unpublished)
  const restore = (version: number) =>
    run(() => restoreRevision(client, row, version), text.review.restored(version))

  return (
    <>
      <PageHeader title={contentTitle(row.kind, draft)} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <StatusBadge status={row.status} />
        <span className="font-mono text-sm text-ink-muted">{row.slug}</span>
        <Link to={`/content/${row.id}`} className="ml-auto text-accent-strong hover:underline">
          {text.review.edit}
        </Link>
      </div>
      {conflict && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-danger">
            {text.review.conflict}
          </p>
          <Button variant="secondary" onClick={onReload}>
            {text.topicSet.reload}
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-8">
        <div className="grid gap-8 lg:grid-cols-2">
          <section aria-labelledby={`${id}-live`} className="flex flex-col gap-3">
            <h2 id={`${id}-live`} className="text-xl font-semibold">
              {text.review.live}
            </h2>
            {published && live ? (
              <adapter.Preview slug={row.slug} content={live} />
            ) : (
              <p className="text-ink-muted">{text.review.notPublished}</p>
            )}
          </section>
          <section aria-labelledby={`${id}-draft`} className="flex flex-col gap-3">
            <h2 id={`${id}-draft`} className="text-xl font-semibold">
              {text.review.draft}
            </h2>
            <adapter.Preview slug={row.slug} content={draft} />
          </section>
        </div>

        <section className="flex flex-col gap-2">
          <h2 id={`${id}-changes`} className="text-xl font-semibold">
            {text.review.changes}
          </h2>
          {changes.length > 0 ? (
            <ul aria-labelledby={`${id}-changes`} className="list-disc pl-5">
              {changes.map((change) => (
                <li key={change}>{change}</li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-muted">{text.review.noChanges}</p>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" disabled={!canPublish} onClick={() => void publish()}>
              {text.review.publish}
            </Button>
            {entries === 'loading' && (
              <p role="status" className="text-ink-muted">
                {text.topicSet.loadingEntries}
              </p>
            )}
            {!statusOk && <p className="text-ink-muted">{text.review.cannotPublishStatus}</p>}
            {statusOk && !sourceOk && <p className="text-danger">{text.review.sourceNotConfirmed}</p>}
          </div>

          {row.status === 'in_review' && (
            <div className="flex max-w-xl flex-col gap-2">
              <label htmlFor={`${id}-note`} className="font-medium">
                {text.review.note}
              </label>
              <textarea
                id={`${id}-note`}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={3}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2"
              />
              <div>
                <Button variant="secondary" disabled={busy || note.trim() === ''} onClick={() => void sendBack()}>
                  {text.review.requestChanges}
                </Button>
              </div>
            </div>
          )}

          {published && (
            <div className="flex flex-wrap items-center gap-3">
              {confirmUnpublish ? (
                <>
                  <Button variant="danger" disabled={busy} onClick={() => void unpublish()}>
                    {text.review.confirmUnpublish}
                  </Button>
                  <Button variant="secondary" disabled={busy} onClick={() => setConfirmUnpublish(false)}>
                    {text.review.cancel}
                  </Button>
                  <p className="text-sm text-ink-muted">{text.review.unpublishHint}</p>
                </>
              ) : (
                <Button variant="danger-quiet" disabled={busy} onClick={() => setConfirmUnpublish(true)}>
                  {text.review.unpublish}
                </Button>
              )}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <h2 id={`${id}-history`} className="text-xl font-semibold">
            {text.review.history}
          </h2>
          {revisions.length === 0 ? (
            <p className="text-ink-muted">{text.review.noHistory}</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-line bg-surface">
              <table aria-labelledby={`${id}-history`} className="w-full text-left">
                <thead>
                  <tr className="border-b border-line text-sm text-ink-muted">
                    {text.review.historyColumns.map((header, index) => (
                      <th key={index} scope="col" className="py-2 pr-4 font-medium">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {revisions.map((revision) => (
                    <tr key={revision.version}>
                      <td className="py-2 pr-4 tabular-nums">{revision.version}</td>
                      <td className="py-2 pr-4">{names.get(revision.publishedBy ?? '') ?? '—'}</td>
                      <td className="py-2 pr-4 tabular-nums">{formatDateTime(revision.publishedAt)}</td>
                      <td className="py-2 pr-4">
                        {confirmRestore === revision.version ? (
                          <div className="flex flex-wrap items-center gap-3">
                            <Button variant="danger" disabled={busy} onClick={() => void restore(revision.version)}>
                              {text.review.confirmRestore}
                            </Button>
                            <Button variant="secondary" disabled={busy} onClick={() => setConfirmRestore(null)}>
                              {text.review.cancel}
                            </Button>
                            <p className="text-sm text-ink-muted">{text.review.restoreHint}</p>
                          </div>
                        ) : (
                          <Button
                            variant="secondary"
                            disabled={busy}
                            aria-label={text.review.restoreLabel(revision.version)}
                            onClick={() => setConfirmRestore(revision.version)}
                          >
                            {text.review.restore}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
