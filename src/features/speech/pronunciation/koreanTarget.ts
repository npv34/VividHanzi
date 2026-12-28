/**
 * Korean text to a Pronunciada scoring target: Hangul -> jamo -> standard pronunciation rules -> ZIPA IPA.
 *
 * Ported from Pronunciada 1.3.1 (Python): pronunciada/text/ko.py (KoG2P), pronunciada/hangul.py
 * (decompose) and the parts of pronunciada/text/_cjk_common.py (Ph, assemble) and pronunciada/core.py
 * (target_from_reference) it uses. Copyright © Moglearn. Licensed under the Apache License, Version 2.0
 * (see THIRD_PARTY_NOTICES.md). Fixtures from Python check the port (koreanTarget.fixtures.json).
 *
 * Shortcut: the round-20 n-insertion inside a word (off by default for Korean in 1.3.1) is not ported;
 * port `_n_insertion_alt` if Pronunciada turns it on.
 */
import type { LessonSentence } from '../../content/course.ts'
import type { PronunciationTarget, TargetWord } from './target.ts'

// ---------------------------------------------------------------- Hangul arithmetic (hangul.py)

const L = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
const V = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'
const T = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ']

type Jamo = [string, string, string]

/** (lead, vowel, tail) of a precomposed Hangul syllable; null otherwise. */
function decompose(ch: string): Jamo | null {
  const o = (ch.codePointAt(0) ?? 0) - 0xac00
  if (ch.length !== 1 || o < 0 || o >= 11172) return null
  return [L[Math.floor(o / 588)]!, V[Math.floor((o % 588) / 28)]!, T[o % 28]!]
}

// ---------------------------------------------------------------- tables (ko.py)

const CLUSTER: Record<string, [string, string]> = {
  ㄳ: ['ㄱ', 'ㅅ'], ㄵ: ['ㄴ', 'ㅈ'], ㄶ: ['ㄴ', 'ㅎ'], ㄺ: ['ㄹ', 'ㄱ'], ㄻ: ['ㄹ', 'ㅁ'],
  ㄼ: ['ㄹ', 'ㅂ'], ㄽ: ['ㄹ', 'ㅅ'], ㄾ: ['ㄹ', 'ㅌ'], ㄿ: ['ㄹ', 'ㅍ'], ㅀ: ['ㄹ', 'ㅎ'], ㅄ: ['ㅂ', 'ㅅ'],
}
const NEUTRAL: Record<string, string> = {
  ㄱ: 'ㄱ', ㄲ: 'ㄱ', ㅋ: 'ㄱ', ㄳ: 'ㄱ', ㄺ: 'ㄱ', ㄴ: 'ㄴ', ㄵ: 'ㄴ', ㄶ: 'ㄴ', ㄷ: 'ㄷ', ㅅ: 'ㄷ', ㅆ: 'ㄷ', ㅈ: 'ㄷ', ㅊ: 'ㄷ',
  ㅌ: 'ㄷ', ㅎ: 'ㄷ', ㄹ: 'ㄹ', ㄼ: 'ㄹ', ㄽ: 'ㄹ', ㄾ: 'ㄹ', ㅀ: 'ㄹ', ㅁ: 'ㅁ', ㄻ: 'ㅁ', ㅂ: 'ㅂ', ㅍ: 'ㅂ', ㅄ: 'ㅂ', ㄿ: 'ㅂ', ㅇ: 'ㅇ',
}
const TENSE: Record<string, string> = { ㄱ: 'ㄲ', ㄷ: 'ㄸ', ㅂ: 'ㅃ', ㅅ: 'ㅆ', ㅈ: 'ㅉ' }
const LAX_TENSE = new Set([...Object.keys(TENSE), ...Object.values(TENSE)])
const TENSED = new Set(Object.values(TENSE))
const ASPIRATE: Record<string, string> = { ㄱ: 'ㅋ', ㄷ: 'ㅌ', ㅂ: 'ㅍ', ㅈ: 'ㅊ' }
const NASAL: Record<string, string> = { ㄱ: 'ㅇ', ㄷ: 'ㄴ', ㅂ: 'ㅁ' }
const OBSTRUENT_CODA = new Set(['ㄱ', 'ㄷ', 'ㅂ'])

// ZIPA writes tense consonants as plain unaspirated stops and ㄹ as [r]
const ONSET_IPA: Record<string, string> = {
  ㄱ: 'k', ㄲ: 'k', ㄴ: 'n', ㄷ: 't', ㄸ: 't', ㄹ: 'r', ㅁ: 'm', ㅂ: 'p', ㅃ: 'p', ㅅ: 's', ㅆ: 's', ㅈ: 'tʃ', ㅉ: 'tʃ', ㅊ: 'tʃʰ',
  ㅋ: 'kʰ', ㅌ: 'tʰ', ㅍ: 'pʰ', ㅎ: 'h',
}
const VOICED_ONSET: Record<string, string> = { ㄱ: 'g', ㄷ: 'd', ㅂ: 'b', ㅈ: 'dʒ' }
const MEDIAL_LAX: Record<string, string> = { ㄱ: 'k', ㄷ: 't', ㅂ: 'b', ㅈ: 'tʃ' }
const CODA_IPA: Record<string, string> = { ㄱ: 'k', ㄴ: 'n', ㄷ: 't', ㄹ: 'l', ㅁ: 'm', ㅂ: 'p', ㅇ: 'ŋ' }
const VOWEL_IPA: Record<string, [string, string]> = {
  ㅏ: ['', 'a'], ㅐ: ['', 'e'], ㅑ: ['j', 'a'], ㅒ: ['j', 'e'], ㅓ: ['', 'ɔ'], ㅔ: ['', 'e'], ㅕ: ['j', 'ɔ'], ㅖ: ['j', 'e'],
  ㅗ: ['', 'o'], ㅘ: ['w', 'a'], ㅙ: ['w', 'e'], ㅚ: ['w', 'e'], ㅛ: ['j', 'o'], ㅜ: ['', 'u'], ㅝ: ['w', 'ɔ'], ㅞ: ['w', 'e'],
  ㅟ: ['w', 'i'], ㅠ: ['j', 'u'], ㅡ: ['', 'ɯ'], ㅢ: ['', 'ɯi'], ㅣ: ['', 'i'],
}
const SINO = '영일이삼사오육칠팔구'
const get = <T>(table: Record<string, T>, key: string): T | undefined => (Object.hasOwn(table, key) ? table[key] : undefined)

// ---------------------------------------------------------------- numbers

function sinoInt(n: bigint): string {
  if (n === 0n) return '영'
  let out = ''
  for (const [u, name] of [[10n ** 12n, '조'], [10n ** 8n, '억'], [10n ** 4n, '만']] as const) {
    if (n >= u) {
      const hi = n / u
      n %= u
      out += (hi === 1n && name === '만' ? '' : sinoInt(hi)) + name
    }
  }
  for (const [u, name] of [[1000n, '천'], [100n, '백'], [10n, '십'], [1n, '']] as const) {
    const d = n / u
    n %= u
    if (d) out += (d === 1n && name ? '' : SINO[Number(d)]) + name
  }
  return out
}

const NATIVE_ONES = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉']
const NATIVE_TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔']
const NATIVE_COUNTERS = ['살', '시간', '명', '마리', '병', '잔', '권', '곳', '통', '벌', '켤레', '그릇', '접시', '조각', '송이', '자루', '채', '척', '군데', '가지', '달', '사람', '개']

const nativeInt = (n: number): string => {
  const tens = Math.floor(n / 10)
  const ones = n % 10
  return tens === 2 && ones === 0 ? '스무' : NATIVE_TENS[tens]! + NATIVE_ONES[ones]!
}

function counterReading(n: number, after: string): string | null {
  const a = after.replace(/^\s+/, '')
  if (a.startsWith('월') && (n === 6 || n === 10)) return n === 6 ? '유' : '시'
  if (n < 1 || n > 99) return null
  if (a.startsWith('개월') || a.startsWith('개국')) return null
  if (a.startsWith('시') && !a.startsWith('시간')) return n <= 12 ? nativeInt(n) : null
  if (a.startsWith('살')) return nativeInt(n)
  if (n <= 19 && NATIVE_COUNTERS.some((c) => a.startsWith(c))) return nativeInt(n)
  return null
}

const digits = (s: string): string => [...s].filter((c) => c >= '0' && c <= '9').map((c) => SINO[Number(c)]).join('')

/** Hangul reading of a number token; `after` is the text that follows it (for counters). */
function numberReading(token: string, after: string): string {
  const pct = token.endsWith('%')
  const tok = token.replace(/%+$/, '').replaceAll(',', '')
  if (!pct && /^\d+$/.test(tok) && !(tok.length > 1 && tok[0] === '0')) {
    const native = counterReading(Number(tok), after)
    if (native !== null) return native
  }
  let s: string
  if (tok.includes('.')) {
    const at = tok.indexOf('.')
    s = sinoInt(BigInt(tok.slice(0, at) || '0')) + '점' + digits(tok.slice(at + 1))
  } else if (tok.length > 1 && tok[0] === '0') s = [...tok].map((c) => (c === '0' ? '공' : SINO[Number(c)])).join('')
  else s = tok.length <= 16 ? sinoInt(BigInt(tok)) : digits(tok)
  return s + (pct ? '퍼센트' : '')
}

// ---------------------------------------------------------------- phones (_cjk_common.py)

/** A phone under construction: ipa, nucleus flag, alternatives (ipa, log-prior), lax / tense marker. */
class Ph {
  ipa: string
  nucleus: boolean
  alts: [string, number][] = []
  tense: boolean | null = null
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

interface Syl { text: string; phones: Ph[] }
interface Wd { text: string; span: [number, number]; syls: Syl[] }
type Block = [string, Jamo]
type Word = [[number, number], Block[]]

const nfkc = (s: string): string => s.normalize('NFKC')
const nfkcDigit = (ch: string): string | null => {
  const c = nfkc(ch)
  return c.length === 1 && c >= '0' && c <= '9' ? c : null
}
const isLatin = (ch: string): boolean => {
  const c = nfkc(ch)
  return c.length === 1 && (/[a-z]/i.test(c) || /\p{Script=Latin}/u.test(c))
}

// ---------------------------------------------------------------- scanning

/** Phrases (between punctuation) of words (between spaces) of Hangul blocks, numbers spelled out. */
function scan(text: string, warnings: string[]): Word[][] {
  const phrases: Word[][] = []
  let phrase: Word[] = []
  let word: Block[] = []
  let start: number | null = null
  const endWord = (pos: number) => {
    if (word.length) phrase.push([[start!, pos], word])
    word = []
    start = null
  }
  const endPhrase = (pos: number) => {
    endWord(pos)
    if (phrase.length) phrases.push(phrase)
    phrase = []
  }
  const n = text.length
  let i = 0
  while (i < n) {
    const ch = text[i]!
    const d = decompose(ch)
    if (d) {
      start ??= i
      word.push([ch, d])
      i++
    } else if (nfkcDigit(ch) !== null) {
      let j = i
      while (j < n && (nfkcDigit(text[j]!) !== null || ('.,'.includes(nfkc(text[j]!)) && j + 1 < n && nfkcDigit(text[j + 1]!) !== null))) j++
      if (j < n && nfkc(text[j]!) === '%') j++
      start ??= i
      for (const c of numberReading(nfkc(text.slice(i, j)), text.slice(j, j + 8))) word.push([c, decompose(c)!])
      i = j
    } else if (isLatin(ch)) {
      let j = i
      while (j < n && (isLatin(text[j]!) || "'-".includes(text[j]!))) j++
      warnings.push(`skipped non-Korean text: ${text.slice(i, j)}`)
      endPhrase(i)
      i = j
    } else if (/\s/.test(ch)) {
      endWord(i)
      i++
    } else {
      const code = ch.codePointAt(0)!
      if (/[\p{P}\p{S}]/u.test(ch)) endPhrase(i)
      else if ((code >= 0x3131 && code <= 0x318e) || (code >= 0x1100 && code <= 0x11ff)) warnings.push(`skipped isolated jamo: ${ch}`)
      else if (!/[\p{Z}\p{C}]/u.test(ch)) {
        warnings.push(`skipped unsupported character: ${ch}`)
        endPhrase(i)
      }
      i++
    }
  }
  endPhrase(n)
  return phrases
}

// ---------------------------------------------------------------- rules

/** The boundary rules on (coda c of a syllable, onset o and vowel v2 of the next); o 'ㅇ' = no onset. */
function pair(c: string, o: string, v2: string, within: boolean): [string, string, string] {
  const tag = ''
  // ㅎ coda
  if (c === 'ㅎ' || c === 'ㄶ' || c === 'ㅀ') {
    const rest = ({ ㅎ: '', ㄶ: 'ㄴ', ㅀ: 'ㄹ' } as Record<string, string>)[c]!
    const asp = get(ASPIRATE, o)
    if (asp) return [rest, asp, 'asp']
    if (o === 'ㅅ') return [rest, 'ㅆ', 'asp']
    if (o === 'ㅇ') return rest ? ['', rest, 'liaison'] : ['', 'ㅇ', 'hdrop']
    if (o === 'ㄴ') return [c === 'ㅎ' ? 'ㄴ' : rest, rest !== 'ㄹ' ? 'ㄴ' : 'ㄹ', 'nasal']
    c = rest || 'ㄷ'
  }
  // obstruent coda + ㅎ -> aspiration
  if (o === 'ㅎ' && c) {
    const cluster = get(CLUSTER, c)
    if (cluster && get(ASPIRATE, cluster[1])) return [cluster[0], ASPIRATE[cluster[1]]!, 'asp']
    const nc = get(NEUTRAL, c) ?? c
    if (get(ASPIRATE, nc) && c !== 'ㄹ') {
      if (nc === 'ㄷ' && v2 === 'ㅣ' && (c === 'ㄷ' || c === 'ㅌ')) return ['', 'ㅊ', 'pal']
      if (['ㅅ', 'ㅆ', 'ㅈ', 'ㅊ', 'ㅌ', 'ㄷ'].includes(c)) return ['', c !== 'ㅈ' ? 'ㅌ' : 'ㅊ', 'asp']
      return ['', ASPIRATE[nc]!, 'asp']
    }
  }
  // liaison (vowel-initial next syllable)
  if (o === 'ㅇ' && c && c !== 'ㅇ') {
    if (v2 === 'ㅣ' && (c === 'ㄷ' || c === 'ㅌ' || c === 'ㄾ')) return [c === 'ㄾ' ? 'ㄹ' : '', c === 'ㄷ' ? 'ㅈ' : 'ㅊ', 'pal']
    const cluster = get(CLUSTER, c)
    if (cluster) return [cluster[0], cluster[1] === 'ㅅ' ? 'ㅆ' : cluster[1], 'liaison'] // 값이 -> 갑씨
    // across words: neutralise first, then link (옷 안 -> 오단)
    return within ? ['', c, 'liaison'] : ['', NEUTRAL[c]!, 'liaison']
  }
  if (!c) return [c, o, tag]
  const nc = c === 'ㄺ' ? (o === 'ㄱ' ? 'ㄹ' : 'ㄱ') : NEUTRAL[c]!
  const tenseTrigger = OBSTRUENT_CODA.has(nc) || ['ㄵ', 'ㄻ', 'ㄼ', 'ㄾ'].includes(c)
  // ㄹ rules
  if (o === 'ㄹ') {
    if (nc === 'ㄴ') return ['ㄹ', 'ㄹ', 'lat'] // 신라 -> 실라
    if (nc === 'ㄹ') return ['ㄹ', 'ㄹ', '']
    if (nc === 'ㅁ' || nc === 'ㅇ') return [nc, 'ㄴ', 'nasal'] // 침략 -> 침냑
    if (nc === 'ㄱ' || nc === 'ㅂ' || nc === 'ㄷ') return [NASAL[nc]!, 'ㄴ', 'nasal'] // 국립 -> 궁닙
  }
  if (nc === 'ㄹ' && o === 'ㄴ') return ['ㄹ', 'ㄹ', 'lat'] // 설날 -> 설랄
  if (get(NASAL, nc) && (o === 'ㄴ' || o === 'ㅁ')) return [NASAL[nc]!, o, 'nasal']
  if (tenseTrigger && get(TENSE, o)) return [nc, TENSE[o]!, 'tense']
  return [nc, o, tag]
}

const finalCoda = (t: string): string => (t === 'ㄺ' ? 'ㄱ' : t === 'ㄼ' ? 'ㄹ' : NEUTRAL[t]!)

/** The rules applied in place on the [L, V, T] syllables of one word. */
function apply(syls: Jamo[], within = true): void {
  for (let k = 0; k < syls.length - 1; k++) {
    const a = syls[k]!
    const b = syls[k + 1]!
    const [nc, no] = pair(a[2], b[0], b[1], within)
    a[2] = nc
    b[0] = no
  }
  const last = syls.at(-1)
  if (last?.[2]) last[2] = finalCoda(last[2])
}

/** ZIPA realisation of ㅡ by onset: u after labials, ə after velars and ㅅ, e elsewhere. */
const eu = (l: string): string => (['ㅂ', 'ㅍ', 'ㅃ'].includes(l) ? 'u' : ['ㄱ', 'ㅋ', 'ㄲ', 'ㅅ', 'ㅆ'].includes(l) ? 'ə' : 'e')

function syllablePhones(l: string, v: string, t: string, prevT: string | null, firstOfWord: boolean, lastOfWord: boolean): Ph[] {
  const out: Ph[] = []
  const voicedCtx = prevT !== null && ['', 'ㄴ', 'ㄹ', 'ㅁ', 'ㅇ'].includes(prevT)
  if (l !== 'ㅇ') {
    let ipa = ONSET_IPA[l]!
    if (l === 'ㄹ' && prevT === 'ㄹ') ipa = 'l'
    else if (get(MEDIAL_LAX, l) && voicedCtx && !firstOfWord) ipa = MEDIAL_LAX[l]!
    else if ((l === 'ㅅ' || l === 'ㅆ') && (v === 'ㅣ' || v === 'ㅟ' || VOWEL_IPA[v]![0] === 'j')) ipa = 'ʃ' // 시 -> ʃi
    const p = new Ph(ipa)
    if (LAX_TENSE.has(l)) p.tense = TENSED.has(l)
    const voiced = get(VOICED_ONSET, l)
    if (voiced) {
      p.alt(ipa !== voiced ? voiced : ONSET_IPA[l]!, -0.3)
      if (l === 'ㅈ') p.alt('ts', -0.7)
    }
    if (l === 'ㄹ' && ipa === 'r') {
      p.alt('ɾ', -0.3)
      p.alt('l', -0.7)
    }
    if (ipa === 'ʃ') p.alt('s', -0.3)
    if (l === 'ㅎ') p.alt('', voicedCtx ? -0.5 : -1.0) // 전화 -> 저놔
    if (l === 'ㄴ' && prevT === 'ㅁ') p.alt('', -0.5) // 습니다 -> [sɯmida]
    if ((l === 'ㅁ' || l === 'ㄴ') && firstOfWord) p.alt(l === 'ㅁ' ? 'b' : 'd', -0.5) // word-initial denasalisation
    if (['ㅊ', 'ㅋ', 'ㅌ', 'ㅍ'].includes(l)) p.alt(ONSET_IPA[l]!.replace(/ʰ+$/, ''), -1.0) // weak aspiration
    out.push(p)
  }
  let [glide, nuc] = VOWEL_IPA[v]!
  if (v === 'ㅢ') {
    if (l !== 'ㅇ') [glide, nuc] = ['', 'i'] // 희 -> hi
    else if (!firstOfWord) nuc = 'i' // 주의 -> 주이
  }
  if (glide) out.push(new Ph(glide))
  if (v === 'ㅡ') nuc = eu(l)
  const n = new Ph(nuc, true)
  if (nuc === 'e') n.alt('ɛ', -0.3) // ㅐ/ㅔ merger
  if (v === 'ㅓ' || v === 'ㅕ' || v === 'ㅝ') {
    n.alt('ʌ', -0.3)
    n.alt('o', -0.7)
  }
  if (v === 'ㅗ' || v === 'ㅛ') {
    if (t === 'ㅇ') {
      n.ipa = 'u' // 공 통 동 -> kuŋ
      n.alt('o', -0.3)
    } else n.alt('u', -0.3)
  }
  if (v === 'ㅡ') {
    for (const a of ['ɯ', 'ə', 'u', 'ɨ', 'e']) n.alt(a, a === 'ɯ' || a === 'ə' ? -0.3 : -0.7)
    if (['ㅅ', 'ㅆ', 'ㅎ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅊ'].includes(l)) n.alt('', -1.0) // devoiced after a voiceless consonant
  }
  if (v === 'ㅢ') {
    n.alt(nuc === 'i' ? 'ɯi' : 'i', -0.5)
    if (l === 'ㅇ' && lastOfWord && !firstOfWord) n.alt('e', -0.5) // genitive 의 -> 에
  }
  out.push(n)
  if (t) out.push(new Ph(CODA_IPA[t]!))
  return out
}

/** Fluent-speech alternatives across a word boundary inside a phrase. */
function cross(aRaw: Jamo, aCan: Jamo, bRaw: Jamo, bCan: Jamo, aPh: Ph[], bPh: Ph[]): void {
  const c = aRaw[2]
  if (!c) return
  const [nc, no, tag] = pair(c, bRaw[0], bRaw[1], false)
  const coda = aPh.at(-1)!.nucleus ? null : aPh.at(-1)!
  const onset = bCan[0] !== 'ㅇ' ? bPh[0]! : null
  if (!coda) return
  if (bRaw[0] === 'ㅇ' && ['ㅣ', 'ㅑ', 'ㅕ', 'ㅛ', 'ㅠ'].includes(bRaw[1]) && aCan[2]) {
    // ㄴ-insertion across words: 할 일 -> [할릴], 무슨 일 -> [무슨닐]
    const ins = get({ ㄹ: 'll', ㄱ: 'ŋn', ㄷ: 'nn', ㅂ: 'mn' } as Record<string, string>, aCan[2]) ?? CODA_IPA[aCan[2]]! + 'n'
    coda.alt(ins, -1.0)
  }
  if (tag === 'liaison' && (get(CODA_IPA, no) !== undefined || get(ONSET_IPA, no) !== undefined)) {
    // the coda linked to the next vowel: voiced / flapped realisation of the same coda slot
    const linked = get({ ㄱ: 'g', ㄷ: 'd', ㅂ: 'b', ㄹ: 'ɾ' } as Record<string, string>, no) ?? get(ONSET_IPA, no) ?? coda.ipa
    coda.alt(linked, -0.5)
    return
  }
  if (['nasal', 'lat', 'asp', 'tense', 'pal'].includes(tag)) {
    coda.alt(nc ? (get(CODA_IPA, get(NEUTRAL, nc) ?? nc) ?? coda.ipa) : '', -0.7)
    if (onset && no !== 'ㅇ') onset.alt(no === 'ㄹ' && nc === 'ㄹ' ? 'l' : ONSET_IPA[no]!, -0.7)
  }
}

function phraseWords(phrase: Word[], text: string): Wd[] {
  // canonical: rules inside each word only
  const canon = phrase.map(([, blocks]) => {
    const sy = blocks.map(([, d]) => [...d] as Jamo)
    blocks.forEach(([ch], k) => {
      if (ch === '밟' && (k + 1 === sy.length || sy[k + 1]![0] !== 'ㅇ')) sy[k]![2] = 'ㅂ' // 밟다 -> 밥따
    })
    apply(sy)
    return sy
  })
  const out: Wd[] = []
  let prevLast: Ph[] | null = null
  let prevRaw: Jamo | null = null
  phrase.forEach(([span, blocks], wi) => {
    const sy = canon[wi]!
    const wd: Wd = { text: text.slice(span[0], span[1]), span, syls: [] }
    blocks.forEach(([orig], si) => {
      const [l, v, t] = sy[si]!
      const prevT = si > 0 ? sy[si - 1]![2] : wi > 0 ? canon[wi - 1]!.at(-1)![2] : null
      wd.syls.push({ text: orig, phones: syllablePhones(l, v, t, prevT, si === 0, si === blocks.length - 1) })
    })
    if (wi > 0 && prevLast && wd.syls.length) cross(prevRaw!, canon[wi - 1]!.at(-1)!, blocks[0]![1], sy[0]!, prevLast, wd.syls[0]!.phones)
    if (wd.syls.length) {
      prevLast = wd.syls.at(-1)!.phones
      prevRaw = blocks.at(-1)![1]
    }
    out.push(wd)
  })
  return out
}

// ---------------------------------------------------------------- target

/** The Pronunciada target of a Korean text (KoG2P, then target_from_reference). */
export function referenceFromHangul(text: string): PronunciationTarget {
  const warnings: string[] = []
  const words = scan(text, warnings).flatMap((phrase) => phraseWords(phrase, text))
  const out: TargetWord[] = []
  for (const w of words) {
    const syls = w.syls.filter((s) => s.phones.length > 0)
    if (!syls.length) continue
    out.push({
      text: w.text,
      char_span: w.span,
      syllables: syls.map((s) => ({
        text: s.text,
        stress: null,
        tone: null,
        tone_lexical: null,
        tone_alts: [],
        phones: s.phones.map((p) => ({ ipa: p.ipa, nucleus: p.nucleus, alts: p.alts, tense: p.tense, length: null })),
      })),
      alternatives: [],
    })
  }
  return { format: 'pronunciada-target', version: 1, lang: 'ko', text, warnings: [...new Set(warnings)], words: out }
}

const HANGUL_SYLLABLE = /[\uac00-\ud7a3]/u
const WORDLIKE_END = /[\p{L}\p{N}]$/u
const WORDLIKE_START = /^[\p{L}\p{N}]/u

/** The sentence as said: words stored without the space between them (older content) get it back. */
export function koreanSentenceText(sentence: LessonSentence): string {
  return sentence.words.reduce((text, { text: word }) => text + (WORDLIKE_END.test(text) && WORDLIKE_START.test(word) ? ' ' : '') + word, '')
}

/** The target of a Korean lesson sentence, or null when it has no Hangul to read. */
export function koreanSentenceTarget(sentence: LessonSentence): PronunciationTarget | null {
  const text = koreanSentenceText(sentence)
  if (!HANGUL_SYLLABLE.test(text)) return null
  try {
    const target = referenceFromHangul(text)
    return target.words.length > 0 ? target : null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------- romanization

const LEAD_LATIN = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h']
const VOWEL_LATIN = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i']
const CODA_LATIN: Record<string, string> = { ㄱ: 'k', ㄴ: 'n', ㄷ: 't', ㄹ: 'l', ㅁ: 'm', ㅂ: 'p', ㅇ: 'ng' }

function romanizeWord(word: string): string {
  const raw = [...word].map((ch) => decompose(ch)!)
  const said = raw.map((syllable) => [...syllable] as Jamo)
  apply(said)
  return said
    .map(([lead, vowel, tail], i) => {
      // The standard does not write tensing: 학교 is hakgyo
      const onset = TENSE[raw[i]![0]] === lead ? raw[i]![0] : lead
      return (onset === 'ㄹ' && said[i - 1]?.[2] === 'ㄹ' ? 'l' : LEAD_LATIN[L.indexOf(onset)]!) + VOWEL_LATIN[V.indexOf(vowel)]! + (tail && CODA_LATIN[tail]!)
    })
    .join('')
}

/** Korean text in Latin letters as it is said (Revised Romanization): 있습니다 → itseumnida. Everything else, single consonants included, stays. */
export const romanizeKorean = (text: string): string =>
  text.replace(/[\uac00-\ud7a3]+|[ㅏ-ㅣ]/gu, (run, at: number) => {
    if (HANGUL_SYLLABLE.test(run)) return (/[ㅏ-ㅣ]/u.test(text[at - 1] ?? '') ? '-' : '') + romanizeWord(run)
    return VOWEL_LATIN[V.indexOf(run)]!
  })
