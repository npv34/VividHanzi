import { useEffect, useRef } from 'react'
import { Button } from '../../../src/components/ui/Button.tsx'
import { ProgressBar } from '../../../src/components/ui/ProgressBar.tsx'
import { checksOf } from '../ai/contentReview.ts'
import { isRunning, type ReviewRun } from '../ai/reviewRun.ts'
import { Dialog } from '../components/Dialog.tsx'
import { text } from '../text.ts'

const t = text.aiReview

/** What AI is reading, has read and found. Closing it does not stop the run. */
export function ReviewProgressDialog({ run, open, onClose, onStop }: { run: ReviewRun; open: boolean; onClose: () => void; onStop: () => void }) {
  const running = isRunning(run)
  const current = useRef<HTMLLIElement>(null)
  const first = run.reading[0]
  useEffect(() => {
    if (open && first) current.current?.scrollIntoView?.({ block: 'center' })
  }, [open, first])

  const parts = run.rows.flatMap(({ title, plan }) => plan.units.map((unit) => ({ id: unit.id, name: unit.where.split(' · ')[0] || title })))
  // Parts of one lesson share its name
  const readingNames = [...new Set(parts.filter((p) => run.reading.includes(p.id)).map((p) => p.name))]
  const asked = Object.values(run.results)
  const status =
    run.state === 'failed' ? t.runFailed(run.message ?? text.error)
    : run.state === 'finished' ? t.runFinished
    : run.state === 'stopped' ? t.runStopped
    : run.state === 'stopping' ? t.stopping
    : t.reading(readingNames)

  const badge = (id: string) => {
    const result = run.results[id]
    if (run.reading.includes(id)) return <span className="font-medium text-accent-strong">{t.partReading}</span>
    if (result === null) return <span className="text-ink-muted">{t.partMissing}</span>
    if (!result) return <span className="text-ink-muted">{running ? t.partWaiting : t.partNotRead}</span>
    return result.ok ? <span className="text-success">✓ {t.partOk}</span> : <span className="text-danger">⚠ {t.partFlagged}</span>
  }

  return (
    <Dialog title={t.runTitle} open={open} onClose={onClose} wide>
      <div className="flex flex-col gap-3">
        <ProgressBar value={run.done} max={run.total} label={t.runTitle} />
        <p role="status">{status}</p>
        <p className="text-sm text-ink-muted">
          {t.runCounts(asked.length, parts.length, asked.filter((r) => r && !r.ok).length)} · {t.callsDone(run.done, run.total)}
        </p>
        <div tabIndex={0} role="region" aria-label={t.partList} className="max-h-[50vh] overflow-y-auto rounded-xl border border-line px-4 py-2">
          {run.rows.map(({ title, plan }) => (
            <section key={plan.rowId} className="py-2">
              <h3 className="font-semibold">{title}</h3>
              {plan.units.length === 0 && <p className="text-sm text-ink-muted">{t.unreadable}</p>}
              <ul>
                {plan.units.map((unit) => (
                  <li key={unit.id} ref={unit.id === first ? current : undefined} className="border-b border-line py-2 last:border-b-0">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        {unit.where && <p>{unit.where}</p>}
                        <p className="text-sm text-ink-muted">{t.checks(checksOf(unit))}</p>
                      </div>
                      <div className="shrink-0 text-sm">{badge(unit.id)}</div>
                    </div>
                    {run.results[unit.id]?.ok === false && (
                      <ul className="mt-1 list-disc pl-5 text-sm text-danger">
                        {(run.results[unit.id]!.issues.length > 0 ? run.results[unit.id]!.issues : [t.noReason]).map((issue, i) => (
                          <li key={i}>{issue}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        {running && <p className="text-sm text-ink-muted">{t.closeHint}</p>}
        <div className="flex justify-end gap-2">
          {running && (
            <Button variant="secondary" disabled={run.state === 'stopping'} onClick={onStop}>
              {run.state === 'stopping' ? t.stopping : t.stop}
            </Button>
          )}
          <Button onClick={onClose}>{running ? t.hide : text.bulk.close}</Button>
        </div>
      </div>
    </Dialog>
  )
}
