import { useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Button } from '../../../../../src/components/ui/Button.tsx'
import { ProgressBar } from '../../../../../src/components/ui/ProgressBar.tsx'
import { buttonClasses } from '../../../../../src/components/ui/buttonStyles.ts'
import { Dialog } from '../../../components/Dialog.tsx'
import { AiFillError, callCourseOutline } from '../../../ai/aiApi.ts'
import { text } from '../../../text.ts'
import type { CourseContent } from '../../../../../src/features/content/course.ts'
import { fingerprintOf, loadRecord, saveRecord, type ImportRecord } from './importRecord.ts'
import { useLessonBuilder } from './useLessonBuilder.ts'
import { buildDigest, cleanPages, textlessShare, type PdfBook } from './pdfPages.ts'
import { readPdf } from './readPdf.ts'
import {
  addLesson, mergeWithPrevious, removeLesson, renameChapter, renameLesson, selectedLessons, setRange, toDraft, toggleLesson,
  type DraftOutline,
} from './outlineEdits.ts'

// The focused control unmounts on a step change; park focus on the dialog frame so its Escape/Tab handling keeps working
const keepFocusInDialog = (el: HTMLElement) => el.closest<HTMLElement>('[role=dialog]')?.focus()

const inputClasses = 'rounded-xl border border-line bg-surface px-3 py-2'

type State =
  | { step: 'choose'; error?: string }
  | { step: 'reading' }
  | { step: 'outlining'; book: PdfBook; warning?: string }
  | { step: 'failed'; book: PdfBook; warning?: string; message: string }
  | { step: 'outline'; book: PdfBook; warning?: string; draft: DraftOutline }

type Props = {
  client: SupabaseClient
  contentId: string
  open: boolean
  onClose: () => void
  onSourceSuggestion: (source: string) => void
  /** Applies `append` to the latest course and saves it; throws when saving fails. */
  onLessonBuilt: (append: (course: CourseContent) => CourseContent) => Promise<void>
  /** Tells the editor a build is running, so it can stay read-only. */
  onBuildingChange?: (building: boolean) => void
  /** The course's language: a Korean textbook is read as Korean. */
  language?: 'zh' | 'ko'
}

export function PdfImportDialog({ client, contentId, open, onClose, onSourceSuggestion, onLessonBuilt, onBuildingChange, language = 'zh' }: Props) {
  const [state, setState] = useState<State>({ step: 'choose' })
  const [file, setFile] = useState<File | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [book, setBook] = useState<PdfBook | null>(null)
  const [dragging, setDragging] = useState(false)
  const [record, setRecord] = useState<ImportRecord | null>(null)
  const recordRef = useRef<ImportRecord | null>(null)
  const outlined = useRef<PdfBook | null>(null)
  const commit = (record: ImportRecord) => {
    // `seen` is changed outside the dialog (review list), so the stored copy wins over ours
    const next = { ...record, seen: loadRecord(contentId, record.fingerprint)?.seen ?? record.seen }
    recordRef.current = next
    setRecord(next)
    saveRecord(contentId, next)
  }
  const builder = useLessonBuilder({ client, recordRef, commit, onSourceSuggestion, onLessonBuilt, language })

  const pick = (chosen: File | undefined, from: HTMLElement) => {
    if (!chosen) return
    // A drop is not filtered by the input's accept attribute
    if (chosen.type !== 'application/pdf' && !chosen.name.toLowerCase().endsWith('.pdf')) {
      setState({ step: 'choose', error: text.pdfImport.notPdf })
      return
    }
    keepFocusInDialog(from)
    builder.reset()
    setBook(null)
    setState({ step: 'reading' })
    setFile(chosen)
  }

  // Another PDF for the same course (spec: a course can be built from several books); only between builds
  const chooseAnother = (from: HTMLElement) => {
    keepFocusInDialog(from)
    builder.reset()
    outlined.current = null
    setBook(null)
    setFile(null)
    setState({ step: 'choose' })
  }

  // Closing (open=false) cancels any read or AI call still running: results are dropped
  useEffect(() => {
    // A book already read stays: closing and reopening must not disturb a build in progress
    if (!open || !file || book) return
    let cancelled = false
    readPdf(file).then(
      (read) => {
        if (cancelled) return
        if (read.pages.length > 2000) return setState({ step: 'choose', error: text.pdfImport.tooLong })
        const share = textlessShare(cleanPages(read.pages))
        if (share >= 0.9) return setState({ step: 'choose', error: text.pdfImport.noText })
        setBook(read)
        setState({ step: 'outlining', book: read, warning: share >= 0.2 ? text.pdfImport.someTextless(Math.round(share * read.pages.length)) : undefined })
      },
      (e: Error) =>
        !cancelled && setState({ step: 'choose', error: e.message === 'pdf_too_large' ? text.pdfImport.tooBig : text.pdfImport.unreadable }),
    )
    return () => {
      cancelled = true
    }
  }, [open, file]) // eslint-disable-line react-hooks/exhaustive-deps -- book is only checked, never a trigger

  useEffect(() => {
    if (!open || !book || outlined.current === book) return
    let cancelled = false
    const cleaned = cleanPages(book.pages)
    const share = textlessShare(cleaned)
    const warning = share >= 0.2 ? text.pdfImport.someTextless(Math.round(share * book.pages.length)) : undefined
    const fingerprint = fingerprintOf(file!, book.pages.length)
    const saved = loadRecord(contentId, fingerprint)
    const found: Promise<ImportRecord> =
      saved
        ? Promise.resolve(saved)
        : callCourseOutline(client, buildDigest(book, cleaned), book.pages.length, language).then((outline) => ({
            fingerprint,
            outline: toDraft(outline, book.pages.length),
            built: {},
            chapters: {},
            review: [],
            seen: [],
          }))
    found.then(
      (record) => {
        // Saved even when closed meanwhile: the outline call is already paid for
        saveRecord(contentId, record)
        if (cancelled) return
        outlined.current = book
        commit(record)
        setState({ step: 'outline', book, warning, draft: record.outline })
      },
      (error) => {
        if (cancelled) return
        const code = error instanceof AiFillError ? error.code : 'other'
        const errors = text.ai.errors as Record<string, string>
        setState({ step: 'failed', book, warning, message: errors[code] ?? errors.other! })
      },
    )
    return () => {
      cancelled = true
    }
  }, [open, book, attempt, client]) // eslint-disable-line react-hooks/exhaustive-deps -- file, contentId and commit only matter together with book

  const edit = (change: (d: DraftOutline) => DraftOutline) =>
    setState((s) => (s.step === 'outline' ? { ...s, draft: change(s.draft) } : s))

  // Every outline edit is remembered
  const draft = state.step === 'outline' ? state.draft : null
  useEffect(() => {
    const current = recordRef.current
    if (draft && current && current.outline !== draft) commit({ ...current, outline: draft })
  }, [draft]) // eslint-disable-line react-hooks/exhaustive-deps -- commit only touches a ref, a state setter and storage

  const { status } = builder
  useEffect(() => onBuildingChange?.(status.running), [status.running]) // eslint-disable-line react-hooks/exhaustive-deps -- report changes only
  const built = record?.built ?? {}
  const todo = state.step === 'outline' ? selectedLessons(state.draft).filter(({ lesson }) => !(lesson.key in built)).length : 0

  const title = state.step === 'outline' ? text.pdfImport.title(state.book.fileName, state.book.pages.length) : text.pdfImport.titleEmpty
  const picking = state.step === 'choose'

  return (
    <Dialog title={title} open={open} onClose={onClose} wide={state.step === 'outline'}>
      <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto pr-1">
        {picking && (
          <>
            <label
              className={`flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed px-6 py-8 text-center has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${
                dragging ? 'border-accent bg-accent-soft' : 'border-line bg-paper hover:border-accent'
              }`}
              onDragOver={(event) => {
                event.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault()
                setDragging(false)
                pick(event.dataTransfer.files[0], event.currentTarget)
              }}
            >
              <span className="font-medium">{text.pdfImport.dropHere}</span>
              <span className={buttonClasses('secondary')}>{text.pdfImport.chooseFile}</span>
              <span className="text-sm text-ink-muted">{text.pdfImport.fileHint}</span>
              <input
                type="file"
                accept="application/pdf"
                aria-label={text.pdfImport.chooseFile}
                className="sr-only"
                onChange={(event) => pick(event.target.files?.[0], event.currentTarget)}
              />
            </label>
            {state.error && <p role="alert" className="text-danger">{state.error}</p>}
          </>
        )}
        {state.step === 'reading' && <p role="status">{text.pdfImport.reading}</p>}
        {'warning' in state && state.warning && <p role="status" className="text-ink-muted">{state.warning}</p>}
        {state.step === 'outlining' && <p role="status">{text.pdfImport.outlining}</p>}
        {state.step === 'failed' && (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-danger">{state.message}</p>
            <Button variant="secondary" onClick={(event) => {
                keepFocusInDialog(event.currentTarget)
                setState({ step: 'outlining', book: state.book, warning: state.warning })
                setAttempt((n) => n + 1)
              }}>{text.pdfImport.retry}</Button>
          </div>
        )}
        {status.running && (
          <>
            <p role="status">{text.pdfImport.building(status.index + 1, status.total, status.title)}</p>
            <ProgressBar value={status.index} max={status.total} label={text.pdfImport.progress} />
          </>
        )}
        {status.message && <p role="alert" className="text-danger">{status.message}</p>}
        {status.finished && <p role="status">{text.pdfImport.done(status.built, status.failed.length)}</p>}
        {status.failed.length > 0 && (
          <div>
            <p className="text-ink-muted">{text.pdfImport.failedHint}</p>
            <h3 className="font-medium">{text.pdfImport.failedLessons}</h3>
            <ul className="text-ink-muted">{status.failed.map((t, i) => <li key={i}>{t}</li>)}</ul>
          </div>
        )}
        {state.step === 'outline' && (
          <fieldset disabled={status.running} className="flex min-w-0 flex-col gap-3">
            <OutlineEditor draft={state.draft} edit={edit} built={built} />
          </fieldset>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
        {state.step === 'outline' && (
          <>
            <p className="mr-auto">{text.pdfImport.selectedCount(selectedLessons(state.draft).length)}</p>
            {status.running && <Button variant="secondary" onClick={builder.stop}>{text.pdfImport.stop}</Button>}
            {!status.running && (
              <Button variant="secondary" onClick={(event) => chooseAnother(event.currentTarget)}>
                {text.pdfImport.chooseAnother}
              </Button>
            )}
            <Button variant="primary" disabled={todo === 0 || status.running} onClick={() => void builder.build(state.book, state.draft)}>
              {text.pdfImport.build(todo)}
            </Button>
          </>
        )}
        <Button variant="secondary" onClick={onClose}>{text.pdfImport.close}</Button>
      </div>
    </Dialog>
  )
}

function OutlineEditor({ draft, edit, built }: { draft: DraftOutline; edit: (change: (d: DraftOutline) => DraftOutline) => void; built: Record<string, string> }) {
  return (
    <>
      {draft.chapters.map((chapter, ci) => (
        <section key={chapter.key} className="flex flex-col gap-2 rounded-xl border border-line p-3">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="shrink-0 text-sm font-medium text-ink-muted">
              {text.pdfImport.chapterLabel(ci + 1)}
            </span>
            <input
              aria-label={text.pdfImport.chapterName(ci + 1)}
              value={chapter.title}
              onChange={(event) => edit((d) => renameChapter(d, chapter.key, event.target.value))}
              className={`${inputClasses} w-full font-semibold`}
            />
          </div>
          {chapter.lessons.length > 0 && (
            <div aria-hidden="true" className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto_11rem] gap-x-3 px-1 text-sm text-ink-muted">
              <span />
              <span>{text.pdfImport.lessonName}</span>
              <span className="w-[9.5rem]">{text.pdfImport.pages}</span>
              <span />
            </div>
          )}
          {chapter.lessons.map((lesson, li) => {
            const name = lesson.title || text.pdfImport.lessonFallback(li + 1)
            const done = lesson.key in built
            const afterBuilt = li > 0 && chapter.lessons[li - 1]!.key in built
            return (
              <div
                key={lesson.key}
                className={`grid grid-cols-[3.5rem_minmax(0,1fr)_auto_11rem] items-center gap-x-3 rounded-lg px-1 py-1 ${lesson.selected ? '' : 'opacity-60'}`}
              >
                {lesson.key in built ? (
                  <span className="whitespace-nowrap text-sm text-success">{text.pdfImport.built}</span>
                ) : (
                  <input type="checkbox" aria-label={name} checked={lesson.selected} onChange={() => edit((d) => toggleLesson(d, lesson.key))} className="size-4" />
                )}
                <input
                  aria-label={`${text.pdfImport.lessonName}, ${name}`}
                  value={lesson.title}
                  disabled={done}
                  onChange={(event) => edit((d) => renameLesson(d, lesson.key, event.target.value))}
                  className={`${inputClasses} w-full`}
                />
                <div className="flex items-center gap-1.5">
                  <PageInput
                    label={text.pdfImport.fromPage(name)}
                    value={lesson.from}
                    disabled={done}
                    onCommit={(n) => edit((d) => setRange(d, lesson.key, n, lesson.to))}
                  />
                  <span aria-hidden="true">–</span>
                  <PageInput
                    label={text.pdfImport.toPage(name)}
                    value={lesson.to}
                    disabled={done}
                    onCommit={(n) => edit((d) => setRange(d, lesson.key, lesson.from, n))}
                  />
                </div>
                <div className="flex justify-end gap-1">
                  {li > 0 && (
                    <Button
                      variant="secondary"
                      aria-label={`${text.pdfImport.merge}, ${name}`}
                      title={text.pdfImport.merge}
                      disabled={done || afterBuilt}
                      className="px-3! py-1.5! text-sm!"
                      onClick={() => edit((d) => mergeWithPrevious(d, lesson.key))}
                    >
                      {text.pdfImport.mergeShort}
                    </Button>
                  )}
                  <Button
                    variant="danger-quiet"
                    disabled={done}
                    aria-label={`${text.pdfImport.remove}, ${name}`}
                    className="px-3! py-1.5! text-sm!"
                    onClick={() => edit((d) => removeLesson(d, lesson.key))}
                  >
                    {text.pdfImport.remove}
                  </Button>
                </div>
              </div>
            )
          })}
          <div>
            <Button variant="secondary" onClick={() => edit((d) => addLesson(d, chapter.key))}>
              {text.pdfImport.addLesson}
            </Button>
          </div>
        </section>
      ))}
      {draft.skipped.length > 0 && (
        <div>
          <h3 className="font-medium">{text.pdfImport.skipped}</h3>
          <ul className="text-ink-muted">
            {draft.skipped.map((s, i) => (
              <li key={i}>{text.pdfImport.skippedRow(s.title, s.from, s.to)}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

/** Keeps what is being typed as text; the range is clamped and swapped only on blur or Enter. */
function PageInput({ label, value, disabled, onCommit }: { label: string; value: number; disabled: boolean; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft !== null && draft.trim() !== '' && Number.isFinite(Number(draft))) onCommit(Number(draft))
    setDraft(null)
  }
  return (
    <input
      type="number"
      aria-label={label}
      disabled={disabled}
      value={draft ?? String(value)}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => event.key === 'Enter' && commit()}
      className={`${inputClasses} w-16 text-center`}
    />
  )
}
