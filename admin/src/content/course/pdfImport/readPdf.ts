// shortcut: chưa có test tự động; kiểm bằng PDF mẫu ở Task 5, thêm test node khi đổi cách tách chữ
import { flattenOutline, linesFromItems, type PdfBook, type TextItem } from './pdfPages.ts'

type OutlineNode = Parameters<typeof flattenOutline>[0][number]

// A bigger file is refused before reading: parsing it would freeze the tab
export const MAX_PDF_BYTES = 50 * 1024 * 1024

export async function readPdf(file: File): Promise<PdfBook> {
  if (file.size > MAX_PDF_BYTES) throw new Error('pdf_too_large')
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  let task: ReturnType<typeof pdfjs.getDocument> | undefined
  try {
    // isEvalSupported is gone in pdfjs 6: it no longer compiles fonts with eval, and the CSP has no 'unsafe-eval'
    task = pdfjs.getDocument({ data: await file.arrayBuffer() })
    const pdf = await task.promise
    const pages: string[][] = []
    for (let n = 1; n <= pdf.numPages; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent()
      const texts: TextItem[] = []
      for (const it of items) {
        if ('str' in it) texts.push({ str: it.str, x: it.transform[4], y: it.transform[5], hasEOL: it.hasEOL, width: it.width })
      }
      pages.push(linesFromItems(texts))
    }
    const info = ((await pdf.getMetadata()).info ?? {}) as { Title?: string; Author?: string }
    const bookmarks = await flattenOutline(((await pdf.getOutline()) ?? []) as OutlineNode[], async (dest) => {
      const resolved = typeof dest === 'string' ? await pdf.getDestination(dest) : dest
      return (await pdf.getPageIndex((resolved as unknown[])[0] as never)) + 1
    })
    return { fileName: file.name, title: info.Title ?? '', author: info.Author ?? '', pages, bookmarks }
  } catch (e) {
    // The dialog only says it could not open the file: the reason is kept here, for whoever looks into it
    console.error('Could not read the PDF', e)
    throw new Error('unreadable_pdf', { cause: e })
  } finally {
    await task?.destroy()
  }
}
