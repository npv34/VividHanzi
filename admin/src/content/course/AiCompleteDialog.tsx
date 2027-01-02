import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../../../../src/components/ui/Button.tsx'
import { buttonClasses } from '../../../../src/components/ui/buttonStyles.ts'
import { parseCourseContent } from '../../../../src/features/content/course.ts'
import { chunkItems } from '../../ai/aiFill.ts'
import { Dialog } from '../../components/Dialog.tsx'
import { text } from '../../text.ts'
import { contentTitle, type ContentRow } from '../contentApi.ts'
import { HandledNotes } from '../ReviewNote.tsx'
import type { CompletionPlan, PartsChoice } from './aiComplete.ts'
import { PART_IDS, type PartId } from './missingParts.ts'
import { ORDER, type CompletionReport, type StepId } from './runCompletion.ts'

export type CompletePhase =
  | { state: 'confirm' }
  | { state: 'running'; step: StepId | null; progress: [number, number] | null }
  | { state: 'done'; report: CompletionReport }

/** What the chosen PDF gives: lessons from the book, lessons the AI writes, pages still to recognise. */
export type BookInfo = { bookLessons: string[]; scannedPages: number; known: boolean } | { error: string }

type Props = {
  course: ContentRow
  courseTitle: string
  plan: CompletionPlan
  notes: ContentRow[]
  estimate: number
  /** Notes AI has not reviewed yet, plus the notes it is about to write. */
  pendingReviews: number
  limit: number | null
  source: string
  phase: CompletePhase
  /** Lessons lacking each part (whatever is ticked). */
  missing: Record<PartId | 'lecture', number>
  choice: PartsChoice
  onChoice: (choice: PartsChoice) => void
  onFile: (file: File | null) => Promise<BookInfo>
  onStart: (courseSource: string, noteSource: string) => void
  onStop: () => void
  onClose: () => void
}

const t = text.course.complete
const inputClasses = 'rounded-xl border border-line bg-surface px-3 py-2'

/** Confirm, follow and report "AI completes the course". The rights box is the person's own tick. */
export function AiCompleteDialog({ course, courseTitle, plan, notes, estimate, pendingReviews, limit, source, phase, missing, choice, onChoice, onFile, onStart, onStop, onClose }: Props) {
  const id = useId()
  const [courseSource, setCourseSource] = useState(source)
  const [noteSource, setNoteSource] = useState<string>(text.bulk.defaultSource)
  const [confirmed, setConfirmed] = useState(false)
  // The last step sends everything for review, which clears the reviewer's notes
  const [handled, setHandled] = useState(false)
  const toHandle = [course, ...notes]
  // Same "nothing to do" as runCompletion: those steps never run
  const amount: Record<StepId, number | null> = {
    parts: plan.partLessons.length,
    lecture: plan.lectureLessons.length,
    fill: chunkItems(plan.blanks).length,
    pinyin: plan.pinyinBatches,
    grammar: plan.grammarPoints.length,
    questions: plan.questionLessons.length,
    check: null,
    review: null,
    submit: null,
  }
  const needed = (s: StepId) => amount[s] !== 0
  const lessons = parseCourseContent(course.draft)?.chapters.reduce((sum, c) => sum + c.lessons.length, 0) ?? 0
  const countOf = (s: StepId) => t.counts[s](amount[s] ?? (s === 'review' ? pendingReviews : s === 'check' ? lessons : notes.length))

  const [book, setBook] = useState<BookInfo | 'reading' | null>(null)
  const [fileName, setFileName] = useState('')
  const [dragging, setDragging] = useState(false)
  // A file taken away (or another picked) while it is still being read must not come back
  const pickCount = useRef(0)
  const chooseFile = async (file: File | null) => {
    const pick = ++pickCount.current
    setFileName(file?.name ?? '')
    setBook(file ? 'reading' : null)
    const info = await onFile(file)
    if (file && pick === pickCount.current) setBook(info)
  }
  // Counted against the plan as ticked now
  const fromBook = (ids: string[]) => plan.partLessons.filter((l) => ids.includes(l.lessonId)).length
  const togglePart = (part: PartId, on: boolean) => onChoice({ ...choice, parts: PART_IDS.filter((p) => (p === part ? on : choice.parts.includes(p))) })

  const running = phase.state === 'running'
  // The button that had focus goes away when the phase changes: keep focus in the dialog
  const stopButton = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (phase.state === 'running') stopButton.current?.focus()
    else if (phase.state === 'done') closeButton.current?.focus()
  }, [phase.state])
  const at = running && phase.step ? ORDER.indexOf(phase.step) : -1
  const runningList = (
    <ul className="flex flex-col gap-1 font-mono text-sm">
      {ORDER.map((s, i) => {
        const mark = !needed(s) ? '' : i < at ? '✓' : i === at ? '▶' : '·'
        const tail = !needed(s) ? t.notNeeded : i === at && running && phase.progress ? `${phase.progress[0]}/${phase.progress[1]}` : ''
        return <li key={s}>{`${mark} ${t.steps[s]}`.trim()}{tail && ` — ${tail}`}</li>
      })}
    </ul>
  )

  const report = phase.state === 'done' ? phase.report : null
  const resultOf = (step: CompletionReport['steps'][number]) =>
    step.state === 'done' ? t.stepDone(step.result?.done ?? 0) : step.state === 'skipped' ? t.notNeeded : step.state === 'stopped' ? (step.result ? `${t.stepStopped}, ${t.stepDone(step.result.done)}` : t.stepStopped) : t.stepNotRun
  const stopText = report?.stoppedBy === 'daily_limit' ? t.dailyLimit : report?.stoppedBy === 'stop' ? t.stopped : report?.stoppedBy === 'ai' ? t.aiStopped(report.error ?? '') : report?.stoppedBy === 'error' ? t.error : null

  return (
    <Dialog title={t.title(courseTitle)} open onClose={() => !running && onClose()} wide>
      {report ? (
        <div className="flex flex-col gap-3">
          <ul className="flex flex-col gap-1 text-sm">
            {report.steps.map((step) => (
              <li key={step.id}>
                {`${step.state === 'done' ? '✓ ' : ''}${t.steps[step.id]} — ${resultOf(step)}`}
                {step.result?.found !== undefined && <p className={step.result.found > 0 ? 'font-medium text-status-review-ink' : ''}>{t.found(step.result.found)}</p>}
                {(step.result?.failed.length ?? 0) > 0 && (
                  <ul className="list-disc pl-5 text-danger">
                    {step.result!.failed.map((f, i) => (
                      <li key={i}>{t.failedItem(f.name, f.reason)}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          {stopText && (
            <p role="alert" className="text-danger">
              {stopText}
            </p>
          )}
          {report.missingDialogue.length > 0 && (
            <>
              <h3 className="font-medium">{t.missingTitle}</h3>
              <ul className="list-disc pl-5 text-sm">
                {report.missingDialogue.map((m) => (
                  <li key={m.lessonId}>{t.missingDialogue(m.title)}</li>
                ))}
              </ul>
            </>
          )}
          <div className="flex justify-end">
            <Button ref={closeButton} onClick={onClose}>{t.close}</Button>
          </div>
        </div>
      ) : running ? (
        <div className="flex flex-col gap-3" role="status">
          {runningList}
          <div className="flex justify-end">
            <Button ref={stopButton} variant="secondary" onClick={onStop}>
              {t.stop}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {Object.values(missing).some((n) => n > 0) && (
          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-medium">{t.partsLegend}</legend>
            {PART_IDS.filter((part) => missing[part] > 0).map((part) => (
              <label key={part} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={choice.parts.includes(part)} onChange={(e) => togglePart(part, e.target.checked)} />
                {t.part[part](missing[part])}
              </label>
            ))}
            {missing.lecture > 0 && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={choice.lecture} onChange={(e) => onChoice({ ...choice, lecture: e.target.checked })} />
                {t.part.lecture(missing.lecture)}
              </label>
            )}
          </fieldset>
          )}
          {plan.partLessons.length > 0 && (
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{t.bookTitle}</h3>
              {book === null ? (
                <label
                  className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-5 text-center hover:border-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${dragging ? 'border-accent bg-accent/5' : 'border-line bg-paper'}`}
                  onDragOver={(event) => {
                    event.preventDefault()
                    setDragging(true)
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault()
                    setDragging(false)
                    const file = event.dataTransfer.files[0]
                    if (file) void chooseFile(file)
                  }}
                >
                  <span className="text-sm">{t.bookDrop}</span>
                  <span className={buttonClasses('secondary')}>{t.bookChoose}</span>
                  <span className="text-sm text-ink-muted">{t.bookHint}</span>
                  <input type="file" accept="application/pdf" aria-label={t.bookFile} className="sr-only" onChange={(e) => void chooseFile(e.target.files?.[0] ?? null)} />
                </label>
              ) : (
                <div className="flex items-start justify-between gap-3 rounded-xl border border-line bg-paper px-4 py-3">
                  <div className="flex min-w-0 flex-col gap-1 text-sm">
                    <span className="truncate font-medium">{fileName}</span>
                    <span role="status" className={book !== 'reading' && 'error' in book ? 'text-danger' : 'text-ink-muted'}>
                      {book === 'reading' ? (
                        t.bookReading
                      ) : 'error' in book ? (
                        book.error
                      ) : (
                        <>
                          {book.known && <span aria-hidden="true">✓ </span>}
                          <span>{book.known ? t.bookSplit(fromBook(book.bookLessons), plan.partLessons.length - fromBook(book.bookLessons)) : t.bookUnknown}</span>
                          {book.scannedPages > 0 && <span> {t.bookScan(book.scannedPages)}</span>}
                        </>
                      )}
                    </span>
                  </div>
                  <Button variant="secondary" onClick={() => void chooseFile(null)}>
                    {t.bookRemove}
                  </Button>
                </div>
              )}
            </section>
          )}
          <p>{ORDER.filter(needed).map(countOf).join(' · ')}</p>
          <p>
            {t.estimate(estimate)}
            {limit !== null && ` ${t.limitNote(limit)}.`}
            {plan.partLessons.length > 0 && ` ${t.estimateGrows}`}
          </p>
          {limit !== null && estimate > limit && <p className="text-danger">{t.overLimit}</p>}
          <details>
            <summary>{t.notesSummary(notes.length)}</summary>
            <ul className="max-h-60 list-disc overflow-y-auto pl-5 text-sm">
              {notes.map((n) => (
                <li key={n.id}>{`${contentTitle('grammar', n.draft)} (${n.slug})`}</li>
              ))}
            </ul>
          </details>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-course`} className="text-sm font-medium">
              {t.courseSource}
            </label>
            <input id={`${id}-course`} value={courseSource} onChange={(e) => setCourseSource(e.target.value)} className={inputClasses} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-notes`} className="text-sm font-medium">
              {t.noteSource}
            </label>
            <input id={`${id}-notes`} value={noteSource} onChange={(e) => setNoteSource(e.target.value)} className={inputClasses} />
          </div>
          <HandledNotes rows={toHandle} handled={handled} onChange={setHandled} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            {t.confirm}
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              {t.cancel}
            </Button>
            <Button
              variant="primary"
              disabled={!confirmed || book === 'reading' || courseSource.trim() === '' || (!handled && toHandle.some((row) => row.reviewNote))}
              onClick={() => onStart(courseSource.trim(), noteSource.trim() || text.bulk.defaultSource)}
            >
              {t.start}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  )
}
