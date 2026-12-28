/**
 * Pinyin to a Pronunciada scoring target, so the scorer needs no Python front-end.
 *
 * Ported from Pronunciada 1.3.1 (Python), keeping its function names in camelCase:
 * pronunciada/reading/zh.py (reference_from_pinyin and what it calls, with sandhi on),
 * pronunciada/text/_cjk_common.py (Ph, Syl, Wd, assemble), pronunciada/core.py
 * (target_from_reference) and data/cjk/zh_tw_tones.txt (zhTwTones.ts).
 * Copyright © Moglearn. Licensed under the Apache License, Version 2.0 (see THIRD_PARTY_NOTICES.md).
 *
 * Shortcuts: the reading is a string (no word dicts), and offsets are UTF-16, so they equal
 * Python's only for text without characters outside the BMP. Fixtures from Python check the port.
 */
import type { LessonSentence } from '../../content/course.ts'
import { ZH_TW_TONES } from './zhTwTones.ts'

export interface TargetPhone {
  ipa: string
  nucleus: boolean
  alts: [string, number][]
  /** Korean only: a tense (true) or lax (false) obstruent. */
  tense: boolean | null
  length: null
}

export interface TargetSyllable {
  text: string
  stress: null
  /** Chinese only. */
  tone: number | null
  tone_lexical: number | null
  tone_alts: number[]
  phones: TargetPhone[]
}

export interface TargetWord {
  text: string
  char_span: [number, number]
  syllables: TargetSyllable[]
  alternatives: []
}

export interface PronunciationTarget {
  format: 'pronunciada-target'
  version: 1
  lang: 'zh' | 'ko'
  text: string
  warnings: string[]
  words: TargetWord[]
}

// ---------------------------------------------------------------- pinyin -> ZIPA

const INITIALS: Record<string, string> = {
  b: 'p', p: 'pʰ', m: 'm', f: 'f', d: 't', t: 'tʰ', n: 'n', l: 'l',
  g: 'k', k: 'kʰ', h: 'x', j: 'tɕ', q: 'tɕʰ', x: 'ɕ',
  zh: 'ʈʂ', ch: 'ʈʂʰ', sh: 'ʂ', r: 'ʐ', z: 'ts', c: 'tsʰ', s: 's',
}
const INIT_RE = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw]?)(.*)$/

// final (after y/w/ü/iu/ui/un normalisation) -> [glide, nucleus, coda] in ZIPA convention
const FINALS: Record<string, [string, string, string]> = {
  a: ['', 'a', ''], o: ['', 'ɔ', ''], e: ['', 'ɤ', ''], ê: ['', 'ɛ', ''],
  ai: ['', 'aɪ', ''], ei: ['', 'eɪ', ''], ao: ['', 'ɑʊ', ''], ou: ['', 'oʊ', ''],
  an: ['', 'a', 'n'], en: ['', 'ə', 'n'], ang: ['', 'ɑ', 'ŋ'], eng: ['', 'ɤ', 'ŋ'],
  ong: ['', 'ʊ', 'ŋ'], er: ['', 'ɑɻ', ''],
  i: ['', 'i', ''], ia: ['j', 'a', ''], ie: ['j', 'ɛ', ''], iao: ['j', 'ɑʊ', ''],
  iou: ['j', 'oʊ', ''], ian: ['j', 'ɛ', 'n'], in: ['', 'i', 'n'], iang: ['j', 'ɑ', 'ŋ'],
  ing: ['', 'i', 'ŋ'], iong: ['j', 'ʊ', 'ŋ'], io: ['j', 'ɔ', ''],
  u: ['', 'u', ''], ua: ['w', 'a', ''], uo: ['w', 'ɔ', ''], uai: ['w', 'aɪ', ''],
  uei: ['w', 'eɪ', ''], uan: ['w', 'a', 'n'], uen: ['w', 'ə', 'n'], uang: ['w', 'ɑ', 'ŋ'],
  ueng: ['w', 'ə', 'ŋ'],
  ü: ['', 'y', ''], üe: ['ɥ', 'œ', ''], üan: ['ɥ', 'œ', 'n'], ün: ['', 'y', 'n'],
  '-i': ['', 'ɯ', ''], // apical vowel after z c s
  '-ir': ['', 'ɨ', ''], // apical vowel after zh ch sh r
  m: ['', 'm', ''], n: ['', 'n', ''], ng: ['', 'ŋ', ''], hm: ['', 'm', ''], hng: ['', 'ŋ', ''],
}
const Y: Record<string, string> = {
  yi: 'i', ya: 'ia', ye: 'ie', yao: 'iao', you: 'iou', yan: 'ian', yin: 'in',
  yang: 'iang', ying: 'ing', yong: 'iong', yo: 'io', yu: 'ü', yue: 'üe', yuan: 'üan', yun: 'ün',
}
const W: Record<string, string> = {
  wu: 'u', wa: 'ua', wo: 'uo', wai: 'uai', wei: 'uei', wan: 'uan', wen: 'uen',
  wang: 'uang', weng: 'ueng',
}

// Plain objects have inherited keys ("constructor"), and the input is user text.
const own = <T>(table: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined

/** 'zhong' -> ['zh', 'ong']; 'yu' -> ['', 'ü']: [initial, normalised final], or null. */
function parsePinyin(input: string): [string, string] | null {
  const base = input.replaceAll('v', 'ü').replaceAll('u:', 'ü')
  if (['m', 'n', 'ng', 'hm', 'hng'].includes(base)) return ['', base]
  if (['e', 'ê', 'eh'].includes(base)) return ['', base === 'e' ? 'e' : 'ê']
  const y = own(Y, base)
  if (y) return ['', y]
  const w = own(W, base)
  if (w) return ['', w]
  const m = INIT_RE.exec(base)
  if (!m) return null
  const ini = m[1]!
  let fin = m[2]!
  if (ini === 'y' || ini === 'w') return null
  if ('jqx'.includes(ini) && ini && fin.startsWith('u')) fin = 'ü' + fin.slice(1)
  if (ini && fin === 'iu') fin = 'iou'
  else if (ini && fin === 'ui') fin = 'uei'
  else if (ini && fin === 'un') fin = 'jqx'.includes(ini) ? 'ün' : 'uen'
  if (fin === 'i' && ['z', 'c', 's'].includes(ini)) fin = '-i'
  else if (fin === 'i' && ['zh', 'ch', 'sh', 'r'].includes(ini)) fin = '-ir'
  if (['b', 'p', 'm', 'f'].includes(ini) && fin === 'o') fin = 'uo' // bo po mo fo are [pwɔ]
  if (!own(FINALS, fin)) return null
  return [ini, fin]
}

// ---------------------------------------------------------------- phones, syllables, words

/** A phone under construction (Ph in _cjk_common.py). */
class Ph {
  ipa: string
  nucleus: boolean
  alts: [string, number][] = []

  constructor(ipa: string, nucleus = false) {
    this.ipa = ipa
    this.nucleus = nucleus
  }

  /** Adds an alternative unless it is the canonical form or present (keeps the better prior). */
  alt(ipa: string, prior: number): void {
    if (ipa === this.ipa) return
    const found = this.alts.find(([a]) => a === ipa)
    if (!found) this.alts.push([ipa, Math.min(0, prior)])
    else if (prior > found[1]) found[1] = prior
  }
}

interface Syl {
  text: string
  phones: Ph[]
  tone: number
  tone_lexical: number
  tone_alts: number[]
}

interface Wd {
  text: string
  span: [number, number]
  syls: Syl[]
}

/** One syllable of the reading, with the rules' working state (S records in zh.py). */
interface Rec {
  ch: string
  w: number
  ci: number
  wl: number
  word: string
  base: string
  lex: number
  tone: number
  alts: number[]
  shown: string
  fixed?: boolean
  neutral?: boolean
  erhua?: boolean
}

// ---------------------------------------------------------------- tone rules

const PARTICLES = new Set([...'的地得了着过吗呢吧啊呀嘛啦哦么们哇哪喽呗咯'])
const ERHUA_NOT = new Set([
  '女儿', '婴儿', '儿女', '幼儿', '孤儿', '健儿', '宠儿', '胎儿', '少儿', '男儿', '患儿',
  '育儿', '孙儿', '混血儿', '新生儿', '儿', '托儿', '产儿', '病儿', '犬儿', '侄儿',
])
const REDUP_SANDHI = new Set(['想想', '走走', '等等', '写写', '洗洗', '讲讲', '找找', '比比', '哪里', '小姐', '打扫'])

/** Python's `ch in chars` for a one-character string: false for the empty string. */
const isIn = (chars: string, ch: string): boolean => ch !== '' && chars.includes(ch)

/** 一 and 不 sandhi (syllables without a character are left alone). */
function yibuSandhi(S: Rec[]): void {
  S.forEach((s, i) => {
    if ((s.ch !== '一' && s.ch !== '不') || s.neutral || s.fixed) return
    const nx = S[i + 1]
    const nt = nx ? (nx.tone === 5 ? nx.lex : nx.tone) : null
    if (s.ch === '不') {
      if (nt === 4) s.tone = 2
      return
    }
    const prev = i > 0 ? S[i - 1]!.ch : ''
    if (!nx || (s.ci === s.wl - 1 && s.wl > 1)) return // 统一, 唯一, 之一, phrase-final
    if (isIn('百千万亿', nx.ch)) {
      if (isIn('十零一二三四五六七八九〇', prev)) return // 二十一万
    } else if (isIn('第零一二三四五六七八九十百千万亿两〇', prev)) {
      return // numbers, ordinals: 第一 十一 一百一十
    } else if (isIn('零一二三四五六七八九十〇', nx.ch)) {
      return // digit strings 一九九五
    }
    if (isIn('月号', nx.ch)) {
      s.alts.push(nt === 4 ? 2 : 4)
      return
    }
    s.tone = nt === 4 ? 2 : 4
  })
}

/** Third-tone sandhi on maximal chains of tone-3 syllables; split3(segment) is true for A+BC (小老虎). */
function thirdToneSandhi(S: Rec[], split3: (seg: Rec[]) => boolean): void {
  let i = 0
  while (i < S.length) {
    if (S[i]!.tone !== 3 || S[i]!.fixed) {
      i++
      continue
    }
    let j = i
    while (j < S.length && S[j]!.tone === 3 && !S[j]!.fixed) j++
    if (j - i >= 2) t3Chain(S.slice(i, j), split3)
    i = j
  }
}

function t3Chain(chain: Rec[], split3: (seg: Rec[]) => boolean): void {
  const segs: Rec[][] = []
  for (const s of chain) {
    const last = segs.at(-1)
    if (last && last[0]!.w === s.w) last.push(s)
    else segs.push([s])
  }
  segs.forEach((seg, k) => {
    const m = seg.length
    let tones: number[]
    let alts: number[][]
    if (m === 1) {
      tones = [3]
      alts = [[]]
    } else if (m === 2) {
      tones = [2, 3]
      alts = [[], []]
    } else if (m === 3) {
      if (split3(seg)) {
        tones = [3, 2, 3] // A+BC: 小老虎
        alts = [[2], [], []]
      } else {
        tones = [2, 2, 3] // AB+C: 展览馆
        alts = [[], [], []]
      }
    } else {
      tones = [...Array<number>(m - 1).fill(2), 3]
      alts = [...Array.from({ length: m - 1 }, (_, q) => (q % 2 === 1 ? [3] : [])), []]
    }
    if (k !== segs.length - 1) {
      tones[m - 1] = 2
      alts[m - 1] = [...alts[m - 1]!, 3]
    }
    seg.forEach((s, q) => {
      s.tone = tones[q]!
      s.alts.push(...alts[q]!)
    })
  })
}

/** 3 + neutral syllable of lexical tone 3 (想想), and Taiwan usage (neutral tone, per-character tones). */
function afterSandhiAlts(S: Rec[], tw: ReadonlyMap<string, number> | null): void {
  for (let i = 0; i < S.length - 1; i++) {
    const a = S[i]!
    const b = S[i + 1]!
    if (a.tone === 3 && b.tone === 5 && b.lex === 3 && a.w === b.w) {
      if (REDUP_SANDHI.has(a.word)) {
        a.tone = 2
        a.alts.push(3)
      } else {
        a.alts.push(2)
      }
    }
  }
  for (const s of S) {
    if (s.tone === 5 && !PARTICLES.has(s.ch) && s.lex !== 5) s.alts.push(s.lex)
    const t = tw?.get(`${s.ch}${s.base}${s.lex}`)
    if (t !== undefined && s.tone === s.lex) s.alts.push(t)
  }
}

// ---------------------------------------------------------------- syllables -> phones

function sylPhones(ini: string, fin: string, s: Rec): Ph[] {
  let [glide, nuc, coda] = FINALS[fin]!
  const out: Ph[] = []
  if (ini) {
    const p = new Ph(INITIALS[ini]!)
    if (ini === 'r') p.alt('ɻ', -0.7)
    if (ini === 'h') p.alt('h', -1.0)
    out.push(p)
  }
  if (glide === 'j' && !ini && (fin === 'iou' || fin === 'iong')) glide = 'y' // ZIPA: you [yoʊ], yong [yʊŋ]
  if (glide) {
    const g = new Ph(glide)
    if (glide === 'y') g.alt('j', -0.5)
    else if (glide === 'j' && ['j', 'q', 'x'].includes(ini)) g.alt('', -1.0) // absorbed by the palatal initial
    out.push(g)
  }
  if (fin === 'eng' && ['sh', 'r', 'h'].includes(ini)) nuc = 'ə'
  const n = new Ph(nuc, true)
  if (fin === 'eng') n.alt(nuc === 'ə' ? 'ɤ' : 'ə', -0.3)
  if (fin === '-i' || fin === '-ir') {
    n.alt('', -1.5) // apical vowel swallowed in fast speech
    n.alt(fin === '-i' ? 'ɨ' : 'ɯ', -0.5)
  }
  if (s.tone === 5 && ['ɤ', 'a', 'ɔ', 'oʊ', 'ə', 'ɛ'].includes(nuc)) n.alt('ə', -0.7) // neutral-tone reduction
  out.push(n)
  if (fin === 'er') {
    n.alt('ɑ', -1.0)
    n.alt('ə˞', -1.0)
  }
  if (coda) {
    const c = new Ph(coda)
    c.alt('', -2.0) // nasal coda realised as vowel nasalisation only
    if (fin === 'in') c.alt('ŋ', -1.0) // -in / -ing merger
    out.push(c)
  }
  return out
}

/** Assimilation of a nasal coda to the next initial. */
function codaAssim(prev: Syl, next: Ph[]): void {
  const last = prev.phones.at(-1)
  if (!last || last.nucleus || last.ipa !== 'n' || next.length === 0) return
  const first = next[0]!.ipa[0]!
  if ('pm'.includes(first)) last.alt('m', -1.0)
  else if ('kx'.includes(first)) last.alt('ŋ', -1.0)
}

function buildWords(S: Rec[], spans: Map<number, [[number, number], string]>): Wd[] {
  const words = new Map<number, Wd>()
  const out: Wd[] = []
  let prevSyl: Syl | null = null
  let prevInfo: Rec | null = null
  for (const s of S) {
    const wi = s.w
    let wd = words.get(wi)
    if (!wd) {
      const [span, shown] = spans.get(wi)!
      wd = { text: shown, span, syls: [] }
      words.set(wi, wd)
      out.push(wd)
    }
    // erhua: word-final 儿 merges into the previous syllable of the same word
    if (
      (s.erhua || (s.ch === '儿' && s.ci === s.wl - 1 && s.wl >= 2 && !ERHUA_NOT.has(s.word))) &&
      prevSyl && prevInfo?.w === wi && s.base === 'er'
    ) {
      prevSyl.text += s.shown
      const last = prevSyl.phones.at(-1)!
      if (!last.nucleus && (last.ipa === 'n' || last.ipa === 'j')) last.alt('', -0.3)
      const er = new Ph('ɻ')
      er.alt('ɑɻ', -0.7)
      er.alt('ə˞', -1.0)
      prevSyl.phones.push(er)
      continue
    }
    const parsed = parsePinyin(s.base)
    if (!parsed) continue
    const phones = sylPhones(parsed[0], parsed[1], s)
    const syl: Syl = {
      text: s.shown,
      phones,
      tone: s.tone,
      tone_lexical: s.lex,
      tone_alts: [...new Set(s.alts.filter((t) => t !== s.tone))].sort((a, b) => a - b),
    }
    wd.syls.push(syl)
    if (prevSyl) codaAssim(prevSyl, phones) // cross-syllable coda alternatives
    prevSyl = syl
    prevInfo = s
  }
  return out
}

// ---------------------------------------------------------------- pinyin parsing

const MARKS: Record<string, number> = { '̄': 1, '́': 2, '̌': 3, '̀': 4 }
const SEP = "'’-"

const validBase = (b: string): boolean => {
  if (b.endsWith('r') && b !== 'er' && b.length > 1 && parsePinyin(b.slice(0, -1))) return true
  return parsePinyin(b) !== null || b === 'er'
}

/** Segments toneless pinyin letters into syllables (longest first, with backtracking). */
function splitLetters(s: string): string[] | null {
  const n = s.length
  const memo = new Map<number, string[] | null>([[n, []]])
  const go = (i: number): string[] | null => {
    if (memo.has(i)) return memo.get(i)!
    let res: string[] | null = null
    for (let j = Math.min(n, i + 7); j > i; j--) {
      const b = s.slice(i, j)
      if (validBase(b)) {
        const rest = go(j)
        if (rest) {
          res = [b, ...rest]
          break
        }
      }
    }
    memo.set(i, res)
    return res
  }
  return go(0)
}

/** [base, written tone 1-5, mark ('·' said neutral, '=' tone fixed, '' none), erhua]. */
type ParsedSyl = [string, number, string, boolean]

function mk(b: string, t: number, dotted: string): ParsedSyl {
  if (b.endsWith('r') && b !== 'er' && !parsePinyin(b) && parsePinyin(b.slice(0, -1))) {
    return [b.slice(0, -1), t, dotted, true]
  }
  if (!parsePinyin(b) && b !== 'er') throw new Error(`not a pinyin syllable: ${b}`)
  return [b, t, dotted, false]
}

/** 'zhi1·dao4' -> zhi 1, dao 4 said neutral; tone marks or digits. Throws if it cannot read it. */
function parseSyllables(word: string): ParsedSyl[] {
  const w = word.trim().toLowerCase().normalize('NFD').replaceAll('ü', 'ü').replaceAll('u:', 'ü').replaceAll('v', 'ü')
  const out: ParsedSyl[] = []
  // pieces between separators and dots; a digit closes a syllable
  const chunks: [string, string][] = []
  let buf = ''
  let dot = ''
  for (const ch of w) {
    if (SEP.includes(ch) || '·•='.includes(ch)) {
      if (buf) chunks.push([buf, dot])
      buf = ''
      dot = '·•'.includes(ch) ? '·' : ch === '=' ? '=' : ''
      continue
    }
    buf += ch
    if (ch >= '0' && ch <= '9') {
      chunks.push([buf, dot])
      buf = ''
      dot = ''
    }
  }
  if (buf) chunks.push([buf, dot])
  for (let [chunk, dotted] of chunks) {
    let digit: number | null = null
    if (/\d$/.test(chunk)) {
      digit = Number(chunk.slice(-1))
      chunk = chunk.slice(0, -1)
    }
    let letters = ''
    const marks = new Map<number, number>()
    for (const ch of chunk) {
      if (ch in MARKS) marks.set(letters.length - 1, MARKS[ch]!)
      else if (!/\p{M}/u.test(ch)) letters += ch
    }
    letters = letters.normalize('NFC')
    if (digit !== null) {
      const sy = validBase(letters) ? [letters] : (splitLetters(letters) ?? [letters])
      for (const b of sy.slice(0, -1)) out.push(mk(b, 5, ''))
      out.push(mk(sy.at(-1)!, digit === 0 || digit === 5 ? 5 : digit, dotted))
      continue
    }
    if (letters === 'r' && out.length > 0) {
      out[out.length - 1]![3] = true // 'na3r'
      continue
    }
    const sy = splitLetters(letters)
    if (!sy) throw new Error(`cannot read pinyin ${chunk}`)
    let pos = 0
    sy.forEach((b, k) => {
      let t = 5
      for (let q = pos; q < pos + b.length; q++) {
        if (marks.has(q)) {
          t = marks.get(q)!
          break
        }
      }
      out.push(mk(b, t, k === 0 ? dotted : ''))
      pos += b.length
    })
  }
  return out
}

// ---------------------------------------------------------------- the pinyin path

const isHan = (ch: string): boolean => /^(?:\p{Script=Han}|〇)$/u.test(ch)

const PUNCT = ',.;:!?，。；：！？、…—()（）「」“”"《》'

interface ReadWord {
  pinyin: string
  pauseBefore: boolean
  syls: ParsedSyl[]
  starts: number[]
  text: string
  span: [number, number] | null
}

/** Words of a reading; punctuation marks a phrase break. */
function readWords(reading: string): ReadWord[] {
  const out: ReadWord[] = []
  let brk = true
  for (const tok of reading.split(new RegExp(`(\\s+|[${PUNCT.replace(/[\]\\^-]/g, '\\$&')}])`))) {
    if (!tok || /^\s+$/.test(tok)) continue
    if (PUNCT.includes(tok)) {
      brk = true
      continue
    }
    const syls: ParsedSyl[] = []
    const starts: number[] = []
    for (const part of tok.split('|')) {
      starts.push(syls.length)
      syls.push(...parseSyllables(part))
    }
    out.push({ pinyin: tok, pauseBefore: brk || out.length === 0, syls, starts, text: '', span: null })
    brk = false
  }
  return out
}

/** The target of a pinyin reading, with the Han characters of `text` aligned one per syllable. */
export function referenceFromPinyin(reading: string, text: string): PronunciationTarget {
  const words = readWords(reading)
  const warnings: string[] = []
  const S: Rec[] = []
  const hanPos = [...text].flatMap((c, i) => (isHan(c) ? [i] : []))
  let k = 0
  let aligned = true
  const need = words.reduce((n, w) => n + w.syls.length + w.syls.filter((s) => s[3]).length, 0)
  if (need !== hanPos.length) {
    warnings.push('characters of the text do not line up with the syllables; character rules off')
    aligned = false
  }
  words.forEach((w, wi) => {
    const chars: string[] = []
    const spans: [number, number][] = []
    if (aligned) {
      for (const s of w.syls) {
        const ps = hanPos.slice(k, k + (s[3] ? 2 : 1))
        k += s[3] ? 2 : 1
        chars.push(ps.map((p) => text[p]).join(''))
        spans.push([ps[0]!, ps.at(-1)! + 1])
      }
    }
    w.text = chars.length ? chars.join('') : w.syls.map(([b, t, , e]) => b + (e ? 'r' : '') + t).join(' ')
    w.span = spans.length ? [spans[0]![0], spans.at(-1)![1]] : null
    const wl = w.syls.length + w.syls.filter((s) => s[3]).length
    w.syls.forEach(([base, t, dotted, erhua], ci) => {
      const tone = dotted === '·' ? 5 : t
      const rec: Rec = {
        ch: chars[ci]?.[0] ?? '', w: wi, ci, wl, word: chars.join(''), base, lex: t, tone, alts: [],
        shown: chars.length ? chars[ci]!.slice(0, 1) : base + t,
      }
      if (dotted === '=') rec.fixed = true
      if (tone === 5) rec.neutral = true
      S.push(rec)
      if (erhua) {
        S.push({
          ch: '儿', w: wi, ci: ci + 1, wl, word: chars.join(''), base: 'er', lex: 5, tone: 5, alts: [],
          shown: chars.length ? chars[ci]!.slice(1) : 'r', erhua: true, neutral: true,
        })
      }
    })
  })
  const ciByWord = new Map<number, number>() // renumber, the erhua 儿 counts as a character
  for (const s of S) {
    s.ci = ciByWord.get(s.w) ?? 0
    ciByWord.set(s.w, s.ci + 1)
  }
  let pos = 0
  for (const w of words) {
    if (!w.span) {
      const j = w.text ? text.indexOf(w.text, pos) : -1
      w.span = j >= 0 ? [j, j + w.text.length] : [pos, pos]
    }
    pos = w.span[1]
  }
  const spans = new Map<number, [[number, number], string]>(words.map((w, wi) => [wi, [w.span!, w.text]]))
  const tw = S.some((s) => s.ch) ? ZH_TW_TONES : null
  const split3 = (seg: Rec[]): boolean => words[seg[0]!.w]!.starts.includes(seg[0]!.ci + 1)

  // phrases (between punctuation): tone rules and sound assimilation stop at a phrase break
  const phrases: Rec[][] = []
  for (const s of S) {
    const lastPhrase = phrases.at(-1)
    if (!lastPhrase || (words[s.w]!.pauseBefore && s.w !== lastPhrase.at(-1)!.w)) phrases.push([])
    phrases.at(-1)!.push(s)
  }
  const out: Wd[] = []
  for (const P of phrases) {
    // aspect particle 过 (guo) vs verb guò: a one-character word after another word
    P.forEach((s, i) => {
      if (s.ch === '过' && s.ci === 0 && s.wl === 1 && s.tone !== 5 && i > 0 && P[i - 1]!.w === s.w - 1) s.alts.push(5)
    })
    yibuSandhi(P)
    thirdToneSandhi(P, split3)
    afterSandhiAlts(P, tw)
    out.push(...buildWords(P, spans))
  }
  return {
    format: 'pronunciada-target',
    version: 1,
    lang: 'zh',
    text,
    warnings: [...new Set(warnings)],
    words: out
      .filter((w) => w.syls.length > 0)
      .map((w) => ({
        text: w.text,
        char_span: w.span,
        syllables: w.syls.map((s) => ({
          text: s.text,
          stress: null,
          tone: s.tone,
          tone_lexical: s.tone_lexical,
          tone_alts: s.tone_alts,
          phones: s.phones.map((p) => ({ ipa: p.ipa, nucleus: p.nucleus, alts: p.alts, tense: null, length: null })),
        })),
        alternatives: [],
      })),
  }
}

// ---------------------------------------------------------------- lesson sentences

/** The reading and text of a lesson sentence: syllables of a word joined by ', erhua r by nothing. */
export function sentenceReading(words: { text: string; pinyin?: string }[]): { reading: string; text: string } {
  const reading = words
    .map((w) =>
      w.pinyin
        ? w.pinyin.trim().split(/\s+/).reduce((acc, syl, i) => (syl === 'r' ? acc + syl : i ? `${acc}'${syl}` : syl), '')
        : w.text,
    )
    .join(' ')
  return { reading, text: words.map((w) => w.text).join('') }
}

/** The target of a lesson sentence, or null when Pronunciada cannot read it or a syllable would not match a character. */
export function sentenceTarget(sentence: LessonSentence): PronunciationTarget | null {
  const { reading, text } = sentenceReading(sentence.words)
  try {
    const target = referenceFromPinyin(reading, text)
    const syllables = target.words.reduce((n, w) => n + w.syllables.length, 0)
    return syllables === [...text].filter(isHan).length ? target : null
  } catch {
    return null
  }
}

/** The tone each syllable is said with, after tone sandhi (你好: 2, 3), as the checker expects it; undefined when it cannot be read. */
export const spokenTones = (sentence: LessonSentence): (number | null)[] | undefined =>
  sentence.words.some((w) => w.pinyin) ? sentenceTarget(sentence)?.words.flatMap((w) => w.syllables.map((s) => s.tone)) : undefined
