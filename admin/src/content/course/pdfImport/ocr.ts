/**
 * Reading a scanned PDF (no text layer) in the browser: each page drawn with pdf.js, then recognised by
 * tesseract.js (docs/superpowers/specs/2026-12-20-pdf-ocr-design.md). Nothing leaves the machine but the
 * recognition data, fetched once from the CDN.
 */
import { readJson, writeJson } from '../../../../../src/lib/storage.ts'

/** Recognition languages: the first pass reads the book's language with Vietnamese, the second its language alone. */
export const OCR_LANGUAGES = {
  ko: { both: 'kor+vie', alone: 'kor' },
  zh: { both: 'chi_sim+vie', alone: 'chi_sim' },
} as const

/** The recognised text as lines: trimmed, single-spaced, the empty ones left out. */
export const linesOfText = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

const storageKey = (key: string) => `vividhanzi-admin:ocr:${key}`

/** The pages recognised so far (null: not yet), or all null when none were, or for a book of another length. */
export function loadOcrPages(key: string, pageCount: number): (string[] | null)[] {
  const saved = readJson(storageKey(key))
  return Array.isArray(saved) && saved.length === pageCount ? (saved as (string[] | null)[]) : Array.from({ length: pageCount }, () => null)
}

/** Saves what is done; a full storage only loses the resume, never the run (writeJson swallows it). */
export function saveOcrPages(key: string, pages: readonly (string[] | null)[]): void {
  writeJson(storageKey(key), pages)
}

/**
 * Recognises every page not done yet, `concurrency` at a time, saving after each, so a closed dialog or a reload
 * goes on from there. Returns the pages in order, or null when stopped.
 */
export async function ocrBook(run: {
  key: string
  pageCount: number
  ocrPage: (pageNumber: number) => Promise<string[]>
  onProgress: (done: number) => void
  stopped: () => boolean
  concurrency?: number
}): Promise<string[][] | null> {
  const pages = loadOcrPages(run.key, run.pageCount)
  const todo = pages.flatMap((page, i) => (page === null ? [i] : []))
  const report = () => run.onProgress(pages.filter((p) => p !== null).length)
  report()
  let next = 0
  // One page failing stops the other lanes too: the reader is closed right after
  let failed = false
  const lane = async () => {
    while (next < todo.length && !run.stopped() && !failed) {
      const i = todo[next++]!
      try {
        pages[i] = await run.ocrPage(i + 1)
      } catch (error) {
        failed = true
        throw error
      }
      saveOcrPages(run.key, pages)
      report()
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, run.concurrency ?? 1) }, lane))
  return pages.every((p) => p !== null) ? (pages as string[][]) : null
}

export interface Ocr {
  /** The lines of page `pageNumber` (from 1). */
  pageLines: (pageNumber: number) => Promise<string[]>
  close: () => Promise<void>
}

// Drawn at twice the PDF size: small print reads much better
const SCALE = 2

/** Pages read at once: half the cores, at most 3 (each worker holds the language data, ~100 MB). */
export const ocrConcurrency = (): number => Math.min(3, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2)))

/** Opens the PDF and `workers` recognition workers for `languages`; `close` frees them all. */
export async function openOcr(file: File, languages: string, workers = 1): Promise<Ocr> {
  const [pdfjs, tesseract, workerPath, corePath] = await Promise.all([
    import('pdfjs-dist'),
    import('tesseract.js'),
    import('tesseract.js/dist/worker.min.js?url').then((m) => m.default),
    import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url').then((m) => m.default),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() })
  const scheduler = tesseract.createScheduler()
  let pdf: Awaited<typeof task.promise>
  try {
    pdf = await task.promise
    // The worker and its WebAssembly core come with the admin (the CSP runs no script from elsewhere). Absolute:
    // tesseract starts the worker from a blob: URL, against which a path like /assets/… cannot be resolved
    const options = { workerPath: new URL(workerPath, location.href).href, corePath: new URL(corePath, location.href).href }
    const made = await Promise.allSettled(Array.from({ length: workers }, () => tesseract.createWorker(languages, 1, options)))
    made.forEach((m) => m.status === 'fulfilled' && scheduler.addWorker(m.value))
    const failed = made.find((m) => m.status === 'rejected')
    if (failed) throw failed.reason
  } catch (error) {
    await scheduler.terminate()
    await task.destroy()
    throw error
  }
  return {
    pageLines: async (pageNumber) => {
      const page = await pdf.getPage(pageNumber)
      try {
        const viewport = page.getViewport({ scale: SCALE })
        const canvas = document.createElement('canvas')
        canvas.width = viewport.width
        canvas.height = viewport.height
        await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise
        const { data } = await scheduler.addJob('recognize', canvas)
        return linesOfText(data.text)
      } finally {
        page.cleanup()
      }
    },
    close: async () => {
      await scheduler.terminate()
      await task.destroy()
    },
  }
}
