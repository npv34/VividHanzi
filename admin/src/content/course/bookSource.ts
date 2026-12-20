/**
 * The PDF a teacher picks in "AI hoàn thiện khoá": which lessons were built from it (the import record on this
 * browser) and the text of their pages, recognised first when the book is a scan and the pages were not saved.
 */
import { cleanPages, textlessShare } from './pdfImport/pdfPages.ts'
import { fingerprintOf, loadRecord, type ImportRecord } from './pdfImport/importRecord.ts'
import { loadOcrPages, OCR_LANGUAGES, ocrConcurrency, openOcr as realOpenOcr, saveOcrPages, type Ocr } from './pdfImport/ocr.ts'
import { readPdf as realReadPdf } from './pdfImport/readPdf.ts'

export interface BookSource {
  /** Lessons built from this file: lesson id → page range. */
  ranges: Map<string, { from: number; to: number }>
  scanned: boolean
  pageCount: number
  /** Pages of the book not recognised yet (a scan only). */
  unreadPages: number
  /** The book's cleaned pages, with every page of `from`..`to` read. */
  pagesFor(from: number, to: number): Promise<string[][]>
  /** A Korean scan only: the pages read again for Korean alone, as when importing. */
  koreanOnly?: (from: number, to: number) => Promise<string>
  close(): Promise<void>
}

export function rangesOf(record: ImportRecord | null): Map<string, { from: number; to: number }> {
  const ranges = new Map<string, { from: number; to: number }>()
  for (const lesson of record?.outline.chapters.flatMap((c) => c.lessons) ?? []) {
    const id = record!.built[lesson.key]
    if (id) ranges.set(id, { from: lesson.from, to: lesson.to })
  }
  return ranges
}

const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

export async function openBookSource(
  file: File,
  contentId: string,
  language: 'zh' | 'ko',
  deps: { readPdf?: typeof realReadPdf; openOcr?: typeof realOpenOcr } = {},
): Promise<BookSource> {
  const openOcr = deps.openOcr ?? realOpenOcr
  const book = await (deps.readPdf ?? realReadPdf)(file)
  const pageCount = book.pages.length
  const fingerprint = fingerprintOf(file, pageCount)
  const ranges = rangesOf(loadRecord(contentId, fingerprint))
  const scanned = textlessShare(book.pages) >= 0.9
  if (!scanned) {
    const cleaned = cleanPages(book.pages)
    return { ranges, scanned, pageCount, unreadPages: 0, pagesFor: async () => cleaned, close: async () => {} }
  }
  // Same saved recognition as the import, so pages read there are not read again
  const languages = OCR_LANGUAGES[language]
  const key = `${fingerprint}:${languages.both}`
  const pages = loadOcrPages(key, pageCount)
  let both: Promise<Ocr> | undefined
  let alone: Promise<Ocr> | undefined
  return {
    ranges,
    scanned,
    pageCount,
    unreadPages: pages.filter((p) => p === null).length,
    pagesFor: async (from, to) => {
      const missing = numbers(from, to).filter((n) => pages[n - 1] === null)
      if (missing.length > 0) {
        both ??= openOcr(file, languages.both, ocrConcurrency())
        const reader = await both
        const read = await Promise.all(missing.map((n) => reader.pageLines(n)))
        missing.forEach((n, i) => (pages[n - 1] = read[i]!))
        saveOcrPages(key, pages)
      }
      return cleanPages(pages.map((p) => p ?? []))
    },
    ...(language === 'ko' && {
      koreanOnly: async (from: number, to: number) => {
        alone ??= openOcr(file, languages.alone, ocrConcurrency())
        const reader = await alone
        const read = await Promise.all(numbers(from, to).map((n) => reader.pageLines(n)))
        return read.map((lines, i) => `[p${from + i}]\n${lines.join('\n')}`).join('\n\n')
      },
    }),
    close: async () => {
      // A reader that failed to open has nothing to close
      await Promise.all([both, alone].map((r) => r?.then((o) => o.close(), () => {})))
    },
  }
}
