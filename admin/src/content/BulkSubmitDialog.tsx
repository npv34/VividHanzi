import type { SupabaseClient } from '@supabase/supabase-js'
import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../../../src/components/ui/Button.tsx'
import { parseGrammarContent, validateGrammar } from '../../../src/features/content/grammar.ts'
import { useDictionaryStore } from '../../../src/features/dictionary/dictionaryContext.ts'
import type { DictionaryStore } from '../../../src/features/dictionary/dictionaryStore.ts'
import { getStudyItem } from '../../../src/features/dictionary/studyItem.ts'
import { Dialog } from '../components/Dialog.tsx'
import { useToast } from '../components/toastContext.ts'
import { toAdminApiError } from '../lib/apiError.ts'
import { text } from '../text.ts'
import { contentTitle, publishContent, saveContent, submitContent, type ContentRow } from './contentApi.ts'
import { toFailure } from './contentFailure.ts'
import { getKindAdapter } from './kinds.tsx'
import { HandledNotes } from './ReviewNote.tsx'

type Skipped = { row: ContentRow; reason: string }

/** The errors that block publishing on the review page too. */
async function publishErrors(store: DictionaryStore, row: ContentRow): Promise<string[]> {
  const adapter = getKindAdapter(row.kind)
  if (!adapter) return [text.review.unsupportedKind]
  const draft = adapter.parse(row.draft) ?? adapter.empty()
  try {
    await store.loadItems(adapter.itemIds(draft))
  } catch {
    return [text.bulk.dictionaryError]
  }
  return adapter.validate(draft, (id) => getStudyItem(store.getSnapshot(), id) !== undefined).errors
}

/** Sends the given grammar notes for review (or, with `publish`, approves and publishes any kind) one by one; `onDone` runs when the dialog closes after a run. */
export function BulkSubmitDialog({ client, rows: chosen, publish = false, onClose, onDone }: { client: SupabaseClient; rows: ContentRow[]; publish?: boolean; onClose: () => void; onDone: () => void }) {
  const id = useId()
  const [rows] = useState(chosen) // the list reloads and clears its selection under the open dialog
  const toast = useToast()
  const dictionary = useDictionaryStore()
  const [source, setSource] = useState<string>(text.bulk.defaultSource)
  const [confirmed, setConfirmed] = useState(false)
  const [handled, setHandled] = useState(false)
  const unhandled = !handled && rows.some((row) => row.reviewNote)
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState(0)
  const [result, setResult] = useState<{ sent: number; skipped: Skipped[]; stopped: boolean } | null>(null)
  const t = text.bulk
  const summary = publish ? t.publishSummary : t.summary

  // Leaving stops the run: ask first (the browser shows its own wording)
  useEffect(() => {
    if (!running) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [running])

  // A second click before the re-render must not start a second run
  const started = useRef(false)
  const run = async () => {
    if (started.current) return
    started.current = true
    const skipped: Skipped[] = []
    let sent = 0
    let stopped = false
    setRunning(true)
    for (const row of rows) {
      const note = publish ? null : parseGrammarContent(row.draft)
      const errors = publish ? await publishErrors(dictionary, row) : note ? validateGrammar(note).errors : [text.error]
      if (errors.length > 0) {
        skipped.push({ row, reason: errors.join('; ') })
      } else {
        try {
          if (publish) await publishContent(client, row)
          else await submitContent(client, await saveContent(client, row, row.draft, source.trim(), true))
          sent += 1
        } catch (error) {
          const kind = toAdminApiError(error).kind
          if (kind !== 'conflict' && kind !== 'invalid') {
            stopped = true
            break
          }
          const failure = toFailure(error)
          skipped.push({ row, reason: failure.kind === 'conflict' ? (publish ? t.publishConflict : t.conflict) : failure.message })
        }
      }
      setDone((n) => n + 1)
    }
    setRunning(false)
    setResult({ sent, skipped, stopped })
    if (sent > 0) toast.success(summary(sent, skipped.length))
    onDone()
  }

  return (
    <Dialog title={publish ? t.publishButton(rows.length) : t.submitButton(rows.length)} open onClose={() => !running && onClose()}>
      {result ? (
        <div className="flex flex-col gap-3">
          <p role="status">{summary(result.sent, result.skipped.length)}</p>
          {result.stopped && <p role="alert" className="text-danger">{publish ? t.publishStopped(rows.length - result.sent - result.skipped.length) : t.stopped}</p>}
          {result.skipped.length > 0 && (
            <>
              <h3 className="font-medium">{publish ? t.publishSkipped : t.skipped}</h3>
              <ul className="max-h-60 list-disc overflow-y-auto pl-5 text-sm">
                {result.skipped.map(({ row, reason }) => (
                  <li key={row.id}>
                    <Link to={`/content/${row.id}${publish ? '/review' : ''}`} className="font-medium text-accent-strong hover:underline">
                      {contentTitle(row.kind, row.draft)}
                    </Link>
                    : {reason}
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="flex justify-end">
            <Button onClick={onClose}>{text.bulk.close}</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {publish ? (
            <p>{t.publishWarning}</p>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <label htmlFor={`${id}-source`} className="text-sm font-medium">
                  {text.bulk.source}
                </label>
                <input id={`${id}-source`} value={source} onChange={(event) => setSource(event.target.value)} disabled={running} className="rounded-xl border border-line bg-surface px-3 py-2" />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={running} />
                {text.bulk.confirm}
              </label>
              <HandledNotes rows={rows} handled={handled} onChange={setHandled} />
            </>
          )}
          {running && <p role="status">{(publish ? t.publishProgress : t.progress)(Math.min(done + 1, rows.length), rows.length)}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose} disabled={running}>
              {text.bulk.cancel}
            </Button>
            <Button onClick={run} disabled={running || (!publish && (!confirmed || unhandled || source.trim() === ''))}>
              {publish ? t.publish : t.send}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  )
}

