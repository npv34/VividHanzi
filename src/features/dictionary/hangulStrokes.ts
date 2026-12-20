/**
 * Stroke data for Hangul, made here (hanzi-writer-data has Chinese characters only): the path of
 * each stroke of the 40 letters, drawn in the standard stroke order, and syllable blocks laid out
 * from them. The result is in the hanzi-writer-data format, so StrokeOrder and WritingPad draw and
 * check Hangul like a Chinese character.
 *
 * Letters are drawn in a unit box (x right, y down, 0-1). A block places each letter in its part of
 * the box; the strokes are then mapped to Hanzi Writer's box (x 0-1024, y 900 down to -124) and
 * given an outline of constant width.
 * Shortcut: the shapes are plain pen strokes, not a typeface; refine a letter's points if it looks off.
 */
import type { StrokeData } from './strokeData.ts'

type Point = [number, number]
type Stroke = Point[]
type Glyph = Stroke[]

// ---------------------------------------------------------------- letters

/** A circle stroke (ㅇ), started at the top and drawn counterclockwise, as it is written. */
const circle = (cx: number, cy: number, r: number): Stroke =>
  Array.from({ length: 25 }, (_, i) => {
    const a = -Math.PI / 2 - (i * 2 * Math.PI) / 24
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Point
  })

const CONSONANTS: Record<string, Glyph> = {
  ㄱ: [[[0.2, 0.25], [0.76, 0.25], [0.73, 0.55], [0.55, 0.8]]],
  ㄴ: [[[0.25, 0.2], [0.25, 0.75], [0.8, 0.75]]],
  ㄷ: [[[0.25, 0.25], [0.78, 0.25]], [[0.25, 0.25], [0.25, 0.75], [0.8, 0.75]]],
  ㄹ: [[[0.25, 0.2], [0.75, 0.2], [0.75, 0.47]], [[0.25, 0.47], [0.75, 0.47]], [[0.25, 0.47], [0.25, 0.8], [0.8, 0.8]]],
  ㅁ: [[[0.25, 0.22], [0.25, 0.78]], [[0.25, 0.22], [0.75, 0.22], [0.75, 0.78]], [[0.25, 0.78], [0.75, 0.78]]],
  ㅂ: [[[0.27, 0.2], [0.27, 0.8]], [[0.73, 0.2], [0.73, 0.8]], [[0.27, 0.5], [0.73, 0.5]], [[0.27, 0.8], [0.73, 0.8]]],
  ㅅ: [[[0.5, 0.2], [0.42, 0.5], [0.2, 0.8]], [[0.47, 0.48], [0.8, 0.8]]],
  ㅇ: [circle(0.5, 0.5, 0.28)],
  ㅈ: [[[0.22, 0.25], [0.72, 0.25], [0.48, 0.52], [0.2, 0.8]], [[0.48, 0.52], [0.8, 0.8]]],
  ㅊ: [[[0.5, 0.1], [0.5, 0.22]], [[0.22, 0.32], [0.72, 0.32], [0.48, 0.57], [0.2, 0.85]], [[0.48, 0.57], [0.8, 0.85]]],
  ㅋ: [[[0.2, 0.25], [0.76, 0.25], [0.73, 0.55], [0.55, 0.8]], [[0.22, 0.5], [0.72, 0.5]]],
  ㅌ: [[[0.25, 0.22], [0.75, 0.22]], [[0.25, 0.5], [0.72, 0.5]], [[0.25, 0.22], [0.25, 0.78], [0.8, 0.78]]],
  ㅍ: [[[0.2, 0.25], [0.8, 0.25]], [[0.38, 0.25], [0.36, 0.75]], [[0.62, 0.25], [0.64, 0.75]], [[0.15, 0.75], [0.85, 0.75]]],
  ㅎ: [[[0.5, 0.1], [0.5, 0.2]], [[0.22, 0.3], [0.78, 0.3]], circle(0.5, 0.62, 0.2)],
}

const V = (x: number): Stroke => [[x, 0.12], [x, 0.88]]
const H = (y: number, x0 = 0.12, x1 = 0.88): Stroke => [[x0, y], [x1, y]]

const SIMPLE_VOWELS: Record<string, Glyph> = {
  ㅏ: [V(0.4), H(0.5, 0.4, 0.68)],
  ㅐ: [V(0.3), H(0.5, 0.3, 0.5), [[0.62, 0.08], [0.62, 0.92]]],
  ㅑ: [V(0.4), H(0.38, 0.4, 0.68), H(0.62, 0.4, 0.68)],
  ㅒ: [V(0.3), H(0.38, 0.3, 0.5), H(0.62, 0.3, 0.5), [[0.62, 0.08], [0.62, 0.92]]],
  ㅓ: [H(0.5, 0.32, 0.6), V(0.6)],
  ㅔ: [H(0.5, 0.2, 0.42), V(0.42), [[0.66, 0.08], [0.66, 0.92]]],
  ㅕ: [H(0.38, 0.3, 0.6), H(0.62, 0.3, 0.6), V(0.6)],
  ㅖ: [H(0.38, 0.18, 0.42), H(0.62, 0.18, 0.42), V(0.42), [[0.66, 0.08], [0.66, 0.92]]],
  ㅗ: [[[0.5, 0.3], [0.5, 0.58]], H(0.58)],
  ㅛ: [[[0.38, 0.3], [0.38, 0.58]], [[0.62, 0.3], [0.62, 0.58]], H(0.58)],
  ㅜ: [H(0.42), [[0.5, 0.42], [0.5, 0.72]]],
  ㅠ: [H(0.42), [[0.38, 0.42], [0.37, 0.72]], [[0.62, 0.42], [0.63, 0.72]]],
  ㅡ: [H(0.5)],
  ㅣ: [[[0.5, 0.1], [0.5, 0.9]]],
}

// ---------------------------------------------------------------- placing

type Box = [number, number, number, number] // x0, y0, x1, y1 in the unit box

const place = (glyph: Glyph, [x0, y0, x1, y1]: Box): Glyph =>
  glyph.map((stroke) => stroke.map(([x, y]) => [x0 + x * (x1 - x0), y0 + y * (y1 - y0)] as Point))

/** Two letters side by side (ㄲ, ㄳ…), the left one written first. */
const pair = (a: Glyph, b: Glyph): Glyph => [...place(a, [0, 0.05, 0.55, 0.95]), ...place(b, [0.45, 0.05, 1, 0.95])]

const DOUBLE: Record<string, [string, string]> = {
  ㄲ: ['ㄱ', 'ㄱ'], ㄸ: ['ㄷ', 'ㄷ'], ㅃ: ['ㅂ', 'ㅂ'], ㅆ: ['ㅅ', 'ㅅ'], ㅉ: ['ㅈ', 'ㅈ'],
  ㄳ: ['ㄱ', 'ㅅ'], ㄵ: ['ㄴ', 'ㅈ'], ㄶ: ['ㄴ', 'ㅎ'], ㄺ: ['ㄹ', 'ㄱ'], ㄻ: ['ㄹ', 'ㅁ'], ㄼ: ['ㄹ', 'ㅂ'],
  ㄽ: ['ㄹ', 'ㅅ'], ㄾ: ['ㄹ', 'ㅌ'], ㄿ: ['ㄹ', 'ㅍ'], ㅀ: ['ㄹ', 'ㅎ'], ㅄ: ['ㅂ', 'ㅅ'],
}

function consonant(letter: string): Glyph | undefined {
  const double = DOUBLE[letter]
  return double ? pair(CONSONANTS[double[0]]!, CONSONANTS[double[1]]!) : CONSONANTS[letter]
}

/** A compound vowel: its horizontal part low on the left, its vertical part on the right. */
const COMPOUND: Record<string, [string, string]> = { ㅘ: ['ㅗ', 'ㅏ'], ㅙ: ['ㅗ', 'ㅐ'], ㅚ: ['ㅗ', 'ㅣ'], ㅝ: ['ㅜ', 'ㅓ'], ㅞ: ['ㅜ', 'ㅔ'], ㅟ: ['ㅜ', 'ㅣ'], ㅢ: ['ㅡ', 'ㅣ'] }

function vowel(letter: string): Glyph | undefined {
  const compound = COMPOUND[letter]
  if (!compound) return SIMPLE_VOWELS[letter]
  return [...place(SIMPLE_VOWELS[compound[0]]!, [0, 0.25, 0.7, 0.85]), ...place(SIMPLE_VOWELS[compound[1]]!, [0.4, 0, 1, 1])]
}

const VERTICAL = new Set([...'ㅏㅐㅑㅒㅓㅔㅕㅖㅣ'])
const HORIZONTAL = new Set([...'ㅗㅛㅜㅠㅡ'])

/** A letter stretched so its strokes span `box` exactly: boxes kept apart keep letters apart. */
function fit(glyph: Glyph, [x0, y0, x1, y1]: Box): Glyph {
  const xs = glyph.flat().map(([x]) => x)
  const ys = glyph.flat().map(([, y]) => y)
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  // A letter with no width or height (ㅡ, ㅣ) sits in the middle of its box
  const at = (v: number, min: number, max: number, a: number, b: number) => (max - min < 1e-6 ? (a + b) / 2 : a + ((v - min) / (max - min)) * (b - a))
  return glyph.map((stroke) => stroke.map(([x, y]) => [at(x, minX, maxX, x0, x1), at(y, minY, maxY, y0, y1)] as Point))
}

/** ㅓ and ㅔ in ㅝ, ㅞ: their short bar raised, clear of the bar of ㅜ (else 워 reads as 위). */
const RAISED: Record<string, Glyph> = {
  ㅓ: [H(0.3, 0.32, 0.6), V(0.6)],
  ㅔ: [H(0.3, 0.2, 0.42), V(0.42), [[0.66, 0.08], [0.66, 0.92]]],
}

// Where the letters of a block go (unit box, y down), stroke middles kept about 0.1 apart: a stroke is 0.075 wide
type Layout = { initial: Box; vowel: Box; across?: Box; final: Box }
const FINAL: Box = [0.2, 0.72, 0.8, 0.95]
function layout(v: string, hasFinal: boolean): Layout {
  if (VERTICAL.has(v)) return hasFinal ? { initial: [0.08, 0.06, 0.5, 0.5], vowel: [0.6, 0.03, 0.9, 0.6], final: FINAL } : { initial: [0.08, 0.2, 0.52, 0.8], vowel: [0.62, 0.05, 0.9, 0.95], final: FINAL }
  if (HORIZONTAL.has(v)) return hasFinal ? { initial: [0.25, 0.04, 0.75, 0.32], vowel: [0.08, 0.42, 0.92, 0.6], final: FINAL } : { initial: [0.22, 0.06, 0.78, 0.5], vowel: [0.08, 0.6, 0.92, 0.88], final: FINAL }
  // A compound vowel: its horizontal part (`across`) under the initial, its vertical part on the right
  return hasFinal
    ? { initial: [0.08, 0.04, 0.46, 0.28], across: [0.06, 0.38, 0.6, 0.58], vowel: [0.7, 0.03, 0.92, 0.62], final: FINAL }
    : { initial: [0.08, 0.06, 0.48, 0.38], across: [0.06, 0.5, 0.62, 0.8], vowel: [0.7, 0.04, 0.92, 0.95], final: FINAL }
}

const LEADS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
const VOWELS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'
const TAILS = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ']

/** The letters of a syllable block, each placed in its part of the unit box; null for anything else. */
function partsOf(ch: string): Glyph[] | null {
  const code = ch.codePointAt(0) ?? 0
  if (ch.length !== 1 || code < 0xac00 || code > 0xd7a3) return null
  const o = code - 0xac00
  const [l, v, t] = [LEADS[Math.floor(o / 588)]!, VOWELS[Math.floor((o % 588) / 28)]!, TAILS[o % 28]!]
  const boxes = layout(v, t !== '')
  const compound = COMPOUND[v]
  const vowelGlyph = compound
    ? [...fit(SIMPLE_VOWELS[compound[0]]!, boxes.across!), ...fit(RAISED[compound[1]] ?? SIMPLE_VOWELS[compound[1]]!, boxes.vowel)]
    : fit(SIMPLE_VOWELS[v]!, boxes.vowel)
  return [fit(consonant(l)!, boxes.initial), vowelGlyph, ...(t ? [fit(consonant(t)!, boxes.final)] : [])]
}

/** The strokes of a letter (compatibility jamo) or a syllable block, in the unit box. */
function glyphOf(ch: string): Glyph | null {
  return partsOf(ch)?.flat() ?? consonant(ch) ?? vowel(ch) ?? null
}

// ---------------------------------------------------------------- Hanzi Writer data

/** Hanzi Writer's box: x 0 to 1024, y 900 (top) down to -124, with a margin. */
const toWriter = ([x, y]: Point): Point => [Math.round(60 + x * 904), Math.round(840 - y * 904)]
const HALF_WIDTH = 34

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]]
const unit = ([x, y]: Point): Point => {
  const length = Math.hypot(x, y) || 1
  return [x / length, y / length]
}
/** The left normal of a direction. */
const normal = ([x, y]: Point): Point => [-y, x]

/** Points on both sides of the median at a constant distance, joined into an outline with flat ends pushed out a little. */
function outline(median: Stroke): string {
  const closed = median.length > 3 && Math.hypot(...sub(median[0]!, median.at(-1)!)) < 1
  const sideAt = (i: number, side: 1 | -1): Point => {
    const p = median[i]!
    const before = median[i - 1] ?? (closed ? median.at(-2)! : undefined)
    const after = median[i + 1] ?? (closed ? median[1]! : undefined)
    const into = before ? unit(sub(p, before)) : undefined
    const out = after ? unit(sub(after, p)) : undefined
    const [nx, ny] = unit(normal(into && out ? [into[0] + out[0], into[1] + out[1]] : (into ?? out)!))
    // A sharp turn keeps its width: the offset grows as the two directions part
    const cos = into && out ? Math.max(0.35, (into[0] * out[0] + into[1] * out[1] + 1) / 2) : 1
    const d = (HALF_WIDTH * side) / Math.sqrt(cos)
    return [p[0] + nx * d, p[1] + ny * d]
  }
  const fmt = (points: Point[]) => points.map(([x, y]) => `${Math.round(x)} ${Math.round(y)}`)
  const left = median.map((_, i) => sideAt(i, 1))
  const right = median.map((_, i) => sideAt(i, -1)).reverse()
  if (closed) return `M ${fmt(left).join(' L ')} Z M ${fmt(right).join(' L ')} Z`
  // Square caps: each end pushed out along the stroke
  const capped = (points: Point[], end: Point, toward: Point): Point[] => {
    const [dx, dy] = unit(sub(end, toward))
    return points.map(([x, y]) => [x + dx * HALF_WIDTH * 0.6, y + dy * HALF_WIDTH * 0.6] as Point)
  }
  const start = capped([left[0]!], median[0]!, median[1]!)
  const finish = capped([left.at(-1)!, right[0]!], median.at(-1)!, median.at(-2)!)
  const back = capped([right.at(-1)!], median[0]!, median[1]!)
  return `M ${fmt([...start, ...left.slice(1, -1), ...finish, ...right.slice(1, -1), ...back]).join(' L ')} Z`
}

/** A median of a few points: Hanzi Writer compares the learner's stroke to it. */
const medianPoints = (stroke: Stroke): number[][] => stroke.map(toWriter)

/** The medians of a block's letters (initial, vowel, final) in Hanzi Writer's box; for tests of the layout. */
export const blockLetters = (ch: string): number[][][][] | null => partsOf(ch)?.map((letter) => letter.map(medianPoints)) ?? null

export const HANGUL_STROKE_SOURCE = 'VividHanzi Hangul'

export const isHangulWritable = (ch: string): boolean => glyphOf(ch) !== null

/** The Hanzi Writer data of a Hangul letter or syllable block; null for any other character. */
export function hangulStrokeData(ch: string): StrokeData | null {
  const glyph = glyphOf(ch)
  if (!glyph) return null
  const medians = glyph.map(medianPoints)
  return { strokes: medians.map((m) => outline(m as Stroke)), medians }
}
