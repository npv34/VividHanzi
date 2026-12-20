import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fingerprintOf, saveRecord, type ImportRecord } from './pdfImport/importRecord.ts'
import { loadOcrPages, saveOcrPages } from './pdfImport/ocr.ts'
import { openBookSource, rangesOf } from './bookSource.ts'

const outline = { chapters: [{ key: 'c1', title: 'C', lessons: [{ key: 'a', title: 'A', from: 1, to: 2, selected: true }, { key: 'b', title: 'B', from: 3, to: 3, selected: true }] }], skipped: [], pageCount: 3 }
const record = (fingerprint: string): ImportRecord => ({ fingerprint, outline, built: { a: 'lesson-a' }, chapters: {}, review: [], seen: [] })
const file = { name: 'book.pdf', size: 10 } as File
const text = (n: number) => Array.from({ length: n }, (_, i) => [`Trang ${i + 1} có đủ chữ để không bị coi là bản scan nhé`])

beforeEach(() => localStorage.clear())

describe('rangesOf', () => {
  it('gives the page range of each lesson built from the file', () => {
    expect(rangesOf(record('f'))).toEqual(new Map([['lesson-a', { from: 1, to: 2 }]]))
    expect(rangesOf(null)).toEqual(new Map())
  })
})

describe('openBookSource', () => {
  it('finds the lessons built from a text PDF and gives their pages', async () => {
    saveRecord('course', record(fingerprintOf(file, 3)))
    const book = await openBookSource(file, 'course', 'ko', { readPdf: async () => ({ fileName: 'book.pdf', title: '', author: '', pages: text(3), bookmarks: [] }) })
    expect(book.scanned).toBe(false)
    expect(book.ranges.get('lesson-a')).toEqual({ from: 1, to: 2 })
    expect((await book.pagesFor(1, 2))[1]).toEqual(['Trang 2 có đủ chữ để không bị coi là bản scan nhé'])
    expect(book.koreanOnly).toBeUndefined()
  })

  it('recognises only the pages of a scan not saved yet, and saves them', async () => {
    const key = `${fingerprintOf(file, 3)}:kor+vie`
    saveOcrPages(key, [['p1 saved'], null, null])
    const pageLines = vi.fn(async (n: number) => [`p${n} read`])
    const close = vi.fn(async () => {})
    const openOcr = vi.fn(async () => ({ pageLines, close }))
    const book = await openBookSource(file, 'course', 'ko', { readPdf: async () => ({ fileName: 'book.pdf', title: '', author: '', pages: [[], [], []], bookmarks: [] }), openOcr })
    expect(book.scanned).toBe(true)
    const pages = await book.pagesFor(1, 2)
    expect(pages.slice(0, 2)).toEqual([['p1 saved'], ['p2 read']])
    expect(pageLines.mock.calls.map((c) => c[0])).toEqual([2])
    expect(loadOcrPages(key, 3)[1]).toEqual(['p2 read'])
    expect(book.ranges.size).toBe(0)
    expect(await book.koreanOnly!(2, 2)).toBe('[p2]\np2 read')
    await book.close()
    expect(close).toHaveBeenCalledTimes(2)
  })
})
