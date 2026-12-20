import { useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Button } from '../../../../../src/components/ui/Button.tsx'
import { buttonClasses } from '../../../../../src/components/ui/buttonStyles.ts'
import type { CourseContent } from '../../../../../src/features/content/course.ts'
import { useDictionaryStore } from '../../../../../src/features/dictionary/dictionaryContext.ts'
import { Dialog } from '../../../components/Dialog.tsx'
import { useToast } from '../../../components/toastContext.ts'
import { aiErrorMessage } from '../../../ai/aiApi.ts'
import { text } from '../../../text.ts'
import { useAnnotate } from '../../reading/pinyinEngine.ts'
import { updateLesson } from '../courseEdits.ts'
import { fingerprintOf, listRecords, loadRecord, saveRecord, type ImportRecord } from './importRecord.ts'
import { setRange } from './outlineEdits.ts'
import { cleanPages, textlessShare, type PdfBook } from './pdfPages.ts'
import { readPdf } from './readPdf.ts'
import { buildOneLesson, loadGrammarCatalog } from './useLessonBuilder.ts'

const inputClasses = 'rounded-xl border border-line bg-surface px-3 py-2'

type Props = {
  client: SupabaseClient
  contentId: string
  lessonId: string
  lessonTitle: string
  open: boolean
  onClose: () => void
  /** Applies `change` to the latest course and saves it; throws when saving fails. */
  onApply: (change: (course: CourseContent) => CourseContent) => Promise<void>
  onReviewsChanged: () => void
  /** The course's language: Korean needs no pinyin engine. */
  language?: 'zh' | 'ko'
}

/** Builds one lesson again from a PDF and puts it in the place of the old one (same id, title and lecture). */
export function RebuildLessonDialog({ client, contentId, lessonId, lessonTitle, open, onClose, onApply, onReviewsChanged, language = 'zh' }: Props) {
  const store = useDictionaryStore()
  const { annotate } = useAnnotate()
  const toast = useToast()
  const [file, setFile] = useState<File | null>(null)
  const [book, setBook] = useState<PdfBook | null>(null)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [reading, setReading] = useState(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  // Closing drops a result still being waited for (the AI call stays charged)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    if (!running) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [running])

  const pick = async (chosen: File | undefined) => {
    if (!chosen) return
    // A drop is not filtered by the input's accept attribute
    if (chosen.type !== 'application/pdf' && !chosen.name.toLowerCase().endsWith('.pdf')) return setError(text.pdfImport.notPdf)
    setError(null)
    setReading(true)
    try {
      const read = await readPdf(chosen)
      if (!alive.current) return
      if (read.pages.length > 2000) return setError(text.pdfImport.tooLong)
      const share = textlessShare(cleanPages(read.pages))
      if (share >= 0.9) return setError(text.pdfImport.noText)
      setWarning(share >= 0.2 ? text.pdfImport.someTextless(Math.round(share * read.pages.length)) : null)
      const saved = loadRecord(contentId, fingerprintOf(chosen, read.pages.length))
      const key = Object.keys(saved?.built ?? {}).find((k) => saved!.built[k] === lessonId)
      const range = saved?.outline.chapters.flatMap((c) => c.lessons).find((l) => l.key === key)
      setFrom(range ? String(range.from) : '')
      setTo(range ? String(range.to) : '')
      setFile(chosen)
      setBook(read)
    } catch (e) {
      if (alive.current) setError((e as Error).message === 'pdf_too_large' ? text.pdfImport.tooBig : text.pdfImport.unreadable)
    } finally {
      if (alive.current) setReading(false)
    }
  }

  const a = Number(from)
  const b = Number(to)
  const count = book?.pages.length ?? 0
  const valid = Number.isInteger(a) && Number.isInteger(b) && from !== '' && to !== '' && a >= 1 && a <= b && b <= count

  const rebuild = async () => {
    if (!book || !file || (!annotate && language === 'zh')) return setError(text.pdfImport.noPinyin)
    setError(null)
    setRunning(true)
    let made: Awaited<ReturnType<typeof buildOneLesson>>
    try {
      made = await buildOneLesson(client, {
        cleaned: cleanPages(book.pages), from: a, to: b, title: lessonTitle, grammar: language === 'ko' ? [] : await loadGrammarCatalog(client), id: lessonId, store, annotate, language,
      })
    } catch (e) {
      if (alive.current) {
        setRunning(false)
        setError(aiErrorMessage(e))
      }
      return
    }
    if (!alive.current) return
    try {
      // The title and the lecture the teacher has now stay: the PDF gives no lecture
      await onApply((course) => {
        const current = course.chapters.flatMap((c) => c.lessons).find((l) => l.id === lessonId)
        return current ? updateLesson(course, { ...made.lesson, title: current.title, ...(current.lecture && { lecture: current.lecture }) }) : course
      })
    } catch {
      // onApply already shows why
      if (alive.current) setRunning(false)
      return
    }
    const fingerprint = fingerprintOf(file, count)
    const strip = (r: ImportRecord): ImportRecord => ({
      ...r,
      review: r.review.filter((i) => i.lessonId !== lessonId),
      seen: r.seen.filter((k) => !k.startsWith(`${lessonId}:`)),
    })
    const records = listRecords(contentId).map(strip)
    records.filter((r) => r.fingerprint !== fingerprint).forEach((r) => saveRecord(contentId, r))
    const own = records.find((r) => r.fingerprint === fingerprint) ?? {
      fingerprint, outline: { chapters: [], skipped: [], pageCount: count }, built: {}, chapters: {}, review: [], seen: [],
    }
    const key = Object.keys(own.built).find((k) => own.built[k] === lessonId)
    saveRecord(contentId, { ...own, outline: key ? setRange(own.outline, key, a, b) : own.outline, review: [...own.review, ...made.review] })
    onReviewsChanged()
    toast.success(text.rebuildLesson.done)
    onClose()
  }

  return (
    <Dialog title={text.rebuildLesson.title} open={open} onClose={onClose}>
      <div className="flex flex-col gap-3">
        {!book && !reading && (
          <label className="flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed border-line bg-paper px-6 py-8 text-center hover:border-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent">
            <span className={buttonClasses('secondary')}>{text.pdfImport.chooseFile}</span>
            <span className="text-sm text-ink-muted">{text.pdfImport.fileHint}</span>
            <input
              type="file"
              accept="application/pdf"
              aria-label={text.pdfImport.chooseFile}
              className="sr-only"
              onChange={(event) => void pick(event.target.files?.[0])}
            />
          </label>
        )}
        {reading && <p role="status">{text.pdfImport.reading}</p>}
        {warning && <p role="status" className="text-ink-muted">{warning}</p>}
        {book && (
          <>
            <div className="flex gap-3">
              <label className="flex flex-col gap-1">
                {text.rebuildLesson.fromPage}
                <input type="number" min={1} max={count} value={from} disabled={running} onChange={(e) => setFrom(e.target.value)} className={`${inputClasses} w-24`} />
              </label>
              <label className="flex flex-col gap-1">
                {text.rebuildLesson.toPage}
                <input type="number" min={1} max={count} value={to} disabled={running} onChange={(e) => setTo(e.target.value)} className={`${inputClasses} w-24`} />
              </label>
            </div>
            <p className="text-ink-muted">{text.rebuildLesson.warning}</p>
          </>
        )}
        {running && <p role="status">{text.rebuildLesson.running}</p>}
        {error && <p role="alert" className="text-danger">{error}</p>}
      </div>
      <div className="mt-4 flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>{text.pdfImport.close}</Button>
        {book && <Button variant="primary" disabled={!valid || running} onClick={() => void rebuild()}>{text.rebuildLesson.run}</Button>}
      </div>
    </Dialog>
  )
}
