/** `scanned`: the pages are text recognised from a scan (OCR), not the PDF's own text layer. */
export type PdfBook = { fileName: string; title: string; author: string; pages: string[][]; bookmarks: { title: string; page: number }[]; scanned?: true }
/** `width`: how wide the item is drawn (pdf.js gives it); lets Korean syllables laid out one by one join up. */
export type TextItem = { str: string; x: number; y: number; hasEOL: boolean; width?: number }

export const DIGEST_LIMIT = 38000

// The supplement radicals that stand for a whole simplified character; NFKC leaves these as they are.
const RADICALS: Record<string, string> = Object.fromEntries(
  Array.from('⻅见⻆角⻉贝⻋车⻓长⻔门⻘青⻙韦⻚页⻛风⻜飞⻝食⻢马⻣骨⻤鬼⻥鱼⻦鸟⻧卤⻨麦⻩黄⻪黾⻬齐⻮齿⻰龙'.matchAll(/(.)(.)/gu), (m) => [m[1], m[2]]),
)

/** Some PDF fonts give look-alike radicals (⼀, ⻋) for ordinary characters (一, 车), which no dictionary lookup matches. */
export const plainHan = (s: string): string => s.replace(/[\u2e80-\u2fdf]/g, (c) => RADICALS[c] ?? c.normalize('NFKC'))

export function linesFromItems(items: TextItem[]): string[] {
  const rows: { y: number; parts: TextItem[] }[] = []
  for (const it of items) {
    const row = rows.find((r) => Math.abs(r.y - it.y) <= 2)
    if (row) row.parts.push(it)
    else rows.push({ y: it.y, parts: [it] })
  }
  return rows
    .sort((a, b) => b.y - a.y)
    .map((r) => joinParts(r.parts.sort((a, b) => a.x - b.x)))
    .filter(Boolean)
}

const HANGUL_END = /\p{Script=Hangul}$/u
const HANGUL_START = /^\p{Script=Hangul}/u

/**
 * The items of a line, apart by spaces; but two Hangul pieces drawn overlapping (a word whose syllables the PDF
 * lays out one by one, each starting before the last ends) are one word. A Korean line's runs of spaces become one.
 */
function joinParts(parts: TextItem[]): string {
  let line = ''
  parts.forEach((part, i) => {
    const text = plainHan(part.str)
    const before = parts[i - 1]
    const overlaps = before?.width !== undefined && part.x < before.x + before.width * 0.9
    const sameWord = overlaps && HANGUL_END.test(before!.str) && HANGUL_START.test(part.str)
    line += i === 0 ? text : sameWord ? text : ` ${text}`
  })
  return (/\p{Script=Hangul}/u.test(line) ? line.replace(/\s+/g, ' ') : line).trim()
}

const PAGE_NUMBER = /^\s*(\d{1,4}|page\s+\d+|-\s*\d+\s*-)\s*$/i
const normalize = (line: string) => line.replace(/\d/g, '#').replace(/\s+/g, ' ').trim()

export function cleanPages(pages: string[][]): string[][] {
  const noNumbers = pages.map((p) => p.filter((l) => !PAGE_NUMBER.test(l)))
  if (pages.length < 5) return noNumbers
  const counts = new Map<string, number>()
  for (const p of noNumbers) {
    const edge = new Set([...p.slice(0, 2), ...p.slice(-2)].map(normalize))
    for (const k of edge) counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  const repeated = (l: string) => (counts.get(normalize(l)) ?? 0) >= pages.length * 0.3
  return noNumbers.map((p) => p.filter((l) => !repeated(l)))
}

export function textlessShare(pages: string[][]): number {
  if (!pages.length) return 0
  const textless = pages.filter((p) => (p.join('').match(/[\p{Script=Han}A-Za-z]/gu) ?? []).length < 20)
  return textless.length / pages.length
}

const STEPS: [number, number][] = [[4, 80], [3, 80], [2, 80], [1, 80], [1, 40], [0, 0]]

export function buildDigest(book: PdfBook, pages: string[][], limit = DIGEST_LIMIT): string {
  const marks = book.bookmarks.map((b) => `p${b.page}: ${b.title.replace(/\s+/g, ' ').trim().slice(0, 80)}`)
  const join = (bm: string[], lines: number, chars: number) =>
    [...(bm.length ? ['Mục lục PDF:', ...bm] : []), ...pages.map((p, i) => `[p${i + 1}] ${p.slice(0, lines).map((l) => l.slice(0, chars)).join(' | ')}`.trimEnd())].join('\n')
  let out = ''
  for (const [lines, chars] of STEPS) {
    out = join(marks, lines, chars)
    if (out.length <= limit) return out
  }
  // bookmarks are halved until it fits (may drop a few more than needed)
  let bm = marks
  while (out.length > limit && bm.length) {
    bm = bm.slice(0, Math.max(0, Math.floor(bm.length / 2)))
    out = join(bm, 0, 0)
  }
  return out.slice(0, limit)
}

type OutlineNode = { title: string; dest: unknown; items?: OutlineNode[] }

/** Bookmarks in document order; each depth level prefixes the title with "- ". A bookmark that does not resolve is skipped. */
export async function flattenOutline(
  nodes: OutlineNode[],
  resolvePage: (dest: unknown) => Promise<number>,
  depth = 0,
): Promise<PdfBook['bookmarks']> {
  const out: PdfBook['bookmarks'] = []
  for (const node of nodes) {
    try {
      out.push({ title: `${'-'.repeat(depth)}${depth ? ' ' : ''}${node.title}`, page: await resolvePage(node.dest) })
    } catch {
      // skip a bookmark that does not resolve
    }
    out.push(...(await flattenOutline(node.items ?? [], resolvePage, depth + 1)))
  }
  return out
}
