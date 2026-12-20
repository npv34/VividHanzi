import { describe, expect, it } from 'vitest'
import { buildDigest, cleanPages, flattenOutline, linesFromItems, plainHan, textlessShare, type PdfBook } from './pdfPages'

const item = (str: string, x: number, y: number) => ({ str, x, y, hasEOL: false })

describe('linesFromItems', () => {
  it('joins the Hangul syllables of a word that a PDF lays out one by one, and keeps the spaces between words', () => {
    // From a textbook: each syllable is its own item, 13 wide; inside a word the next starts before the last ends
    const syllable = (str: string, x: number) => ({ str, x, y: 100, hasEOL: false, width: 13 })
    const row = [{ str: '- 수박보다', x: 97, y: 100, hasEOL: false, width: 67 }, syllable('사', 167), syllable('과', 177), syllable('를', 187), syllable('많', 200), syllable('이', 210), syllable('먹', 224), syllable('어', 234), syllable('요', 244), { str: ': Ăn nhiều táo', x: 254, y: 100, hasEOL: false, width: 100 }]
    expect(linesFromItems(row)).toEqual(['- 수박보다 사과를 많이 먹어요 : Ăn nhiều táo'])
  })
  it('keeps the old spacing for Chinese', () => {
    const han = (str: string, x: number) => ({ str, x, y: 100, hasEOL: false, width: 13 })
    expect(linesFromItems([han('你', 0), han('好', 10)])).toEqual(['你 好'])
  })

  it('joins same-y items by x and puts higher y first', () => {
    expect(linesFromItems([item('world', 50, 100), item('low', 0, 50), item('hello', 0, 101)])).toEqual(['hello world', 'low'])
  })
  it('drops blank lines', () => {
    expect(linesFromItems([item('  ', 0, 10), item('a', 0, 20)])).toEqual(['a'])
  })
  it('turns look-alike radicals into ordinary characters and leaves punctuation alone', () => {
    expect(linesFromItems([item('还⾏，⾼速公路上的⻋太多了！', 0, 10)])).toEqual(['还行，高速公路上的车太多了！'])
  })
})

describe('plainHan', () => {
  it('handles every look-alike found in published content', () => {
    const out = plainHan('⻋⼀⽤⽂⽓⼉⼈⾼⾬⼤⾏⼿⾃⼰⿇⽹⽒⽐⻜⼏⾛⽅⽩')
    expect(out).toBe('车一用文气儿人高雨大行手自己麻网氏比飞几走方白')
    expect(out).not.toMatch(/[\u2e80-\u2fdf]/)
  })
})

describe('cleanPages', () => {
  const page = (i: number) => ['Elementary Chinese I', i === 4 ? 'Lesson 3' : `body ${'x'.repeat(i)}`, String(i + 1)]
  it('removes repeated headers and page numbers but keeps one-off lines', () => {
    const out = cleanPages(Array.from({ length: 10 }, (_, i) => page(i)))
    expect(out[0]).toEqual(['body '])
    expect(out[4]).toEqual(['Lesson 3'])
  })
  it('removes Page N and - N - forms', () => {
    expect(cleanPages([['Page 12', '- 12 -', 'text']])).toEqual([['text']])
  })
  it('keeps repeated lines in a 3-page book', () => {
    const out = cleanPages([0, 1, 2].map((i) => ['Title', `b${i}`]))
    expect(out[0]).toEqual(['Title', 'b0'])
  })
})

describe('textlessShare', () => {
  it('is 0.9 when 9 of 10 pages are empty', () => {
    const pages = [['这是一段足够长的文字用来测试内容二十个字符以上才算有字啊啊']].concat(Array(9).fill([]))
    expect(textlessShare(pages)).toBe(0.9)
  })
})

describe('buildDigest', () => {
  const book = (pages: string[][], bookmarks: PdfBook['bookmarks'] = []): PdfBook => ({ fileName: 'a.pdf', title: '', author: '', pages, bookmarks })
  it('fits a 300-page book under the limit with every page present', () => {
    const pages = Array.from({ length: 300 }, () => Array(30).fill('a'.repeat(120)))
    const out = buildDigest(book(pages), pages)
    expect(out.length).toBeLessThanOrEqual(38000)
    for (let n = 1; n <= 300; n++) expect(out).toContain(`[p${n}]`)
  })
  it('starts with the bookmarks when present', () => {
    const out = buildDigest(book([['a']], [{ title: 'Ch1', page: 1 }]), [['a']])
    expect(out.startsWith('Mục lục PDF:\np1: Ch1')).toBe(true)
  })
  it('keeps 4 lines per page for a short book', () => {
    const pages = [['1', '2', '3', '4', '5'], ['a', 'b']]
    const out = buildDigest(book(pages), pages)
    expect(out).toContain('[p1] 1 | 2 | 3 | 4')
    expect(out).not.toContain('5')
  })
  it('stays under the limit for a 2000-page book', () => {
    const pages = Array.from({ length: 2000 }, () => Array(30).fill('a'.repeat(120)))
    const out = buildDigest(book(pages), pages)
    expect(out.length).toBeLessThanOrEqual(38000)
    expect(out).toContain('[p1]')
    expect(out).toContain('[p2000]')
  })
  it('trims 5000 long bookmarks and keeps every page marker', () => {
    const pages = Array.from({ length: 100 }, () => ['line'])
    const bookmarks = Array.from({ length: 5000 }, (_, i) => ({ title: 'T'.repeat(300), page: (i % 100) + 1 }))
    const out = buildDigest(book(pages, bookmarks), pages)
    expect(out.length).toBeLessThanOrEqual(38000)
    for (let n = 1; n <= 100; n++) expect(out).toContain(`[p${n}]`)
  })
  it('keeps a bookmark title with a newline on one line', () => {
    const out = buildDigest(book([['a']], [{ title: 'Ch\n  1', page: 1 }]), [['a']])
    expect(out).toContain('p1: Ch 1\n[p1]')
  })
})

describe('flattenOutline', () => {
  it('walks children depth-first, prefixing "- " per depth, and skips a failing node only', async () => {
    const tree = [
      { title: 'Lesson 1', dest: 'a', items: [{ title: 'Dialogue 1', dest: 'b', items: [{ title: 'Deep', dest: 'c', items: [] }] }, { title: 'Broken', dest: 'x', items: [] }, { title: 'Dialogue 2', dest: 'd', items: [] }] },
      { title: 'Lesson 2', dest: 'e', items: [] },
    ]
    const pages: Record<string, number> = { a: 1, b: 2, c: 3, d: 4, e: 5 }
    const resolve = async (dest: unknown) => {
      if (!(dest as string in pages)) throw new Error('no')
      return pages[dest as string]!
    }
    expect(await flattenOutline(tree, resolve)).toEqual([
      { title: 'Lesson 1', page: 1 },
      { title: '- Dialogue 1', page: 2 },
      { title: '-- Deep', page: 3 },
      { title: '- Dialogue 2', page: 4 },
      { title: 'Lesson 2', page: 5 },
    ])
  })
})
