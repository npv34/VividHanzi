import { HANGUL } from '../../../languages/script.ts'
import { splitSyllables } from '../../../lib/tones.ts'
import type { LessonSentence } from '../../content/course.ts'

const DIGITS = '零一二三四五六七八九'
const isHan = (char: string) => /\p{Script=Han}/u.test(char)

/** 1 to 9999 as it is said; longer ones digit by digit. */
function hanziNumber(digits: string): string {
  const oneByOne = [...digits].map((digit) => DIGITS[Number(digit)]!).join('')
  const value = Number(digits)
  if (digits.length > 4 || digits.startsWith('0')) return oneByOne
  const units = ['', '十', '百', '千']
  let said = ''
  let skipped = false
  ;[...digits].forEach((digit, i) => {
    if (digit === '0') {
      skipped = true
      return
    }
    said += (skipped ? '零' : '') + DIGITS[Number(digit)]! + units[digits.length - 1 - i]!
    skipped = false
  })
  // 十二, not 一十二
  return value >= 10 && value < 20 ? said.slice(1) : said
}

/** The recognizer writes numbers in digits; the lessons mostly write what is said. A year is said digit by digit. */
export const hanziNumbers = (text: string): string =>
  text
    .replace(/(\d+)%/g, '百分之$1')
    .replace(/(\d{4})(?=年)/g, (year) => [...year].map((digit) => DIGITS[Number(digit)]!).join(''))
    .replace(/\d+/g, hanziNumber)

const SINO = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구']
const NATIVE = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉']
const NATIVE_TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔']

/** 백, not 일백. */
function sinoNumber(n: number): string {
  if (n >= 10_000) return (n >= 20_000 ? sinoNumber(Math.floor(n / 10_000)) : '') + '만' + sinoNumber(n % 10_000)
  return [[1000, '천'], [100, '백'], [10, '십'], [1, '']].reduce((said, [size, name]) => {
    const digit = Math.floor(n / (size as number)) % 10
    return digit === 0 ? said : said + (digit === 1 && size !== 1 ? '' : SINO[digit]!) + name
  }, '')
}
const nativeNumber = (n: number) => (n === 20 ? '스무' : NATIVE_TENS[Math.floor(n / 10)]! + NATIVE[n % 10]!)

/** Korean counts in two ways, hours in one and minutes in the other, and digits do not tell which was said: every reading. */
function koreanReadings(text: string): string[] {
  const parts = text.replace(/%/g, '퍼센트').split(/(\d+)/)
  return parts.reduce<string[]>(
    (readings, part) => {
      if (!/^\d+$/.test(part)) return readings.map((reading) => reading + part)
      const n = Number(part)
      const ways = n === 0 || n >= 100_000_000 ? [part] : n < 100 && readings.length < 16 ? [sinoNumber(n), nativeNumber(n)] : [sinoNumber(n)]
      return readings.flatMap((reading) => ways.map((way) => reading + way))
    },
    [''],
  )
}

/** Which of `expected` were said, in order: the longest run of matches, with anything in between. */
function inOrder<T>(expected: readonly T[], heard: readonly T[], alike: (a: T, b: T) => boolean): boolean[] {
  const best = Array.from({ length: expected.length + 1 }, () => new Array<number>(heard.length + 1).fill(0))
  for (let i = expected.length - 1; i >= 0; i--)
    for (let j = heard.length - 1; j >= 0; j--) best[i]![j] = alike(expected[i]!, heard[j]!) ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!)
  const said = expected.map(() => false)
  for (let i = 0, j = 0; i < expected.length && j < heard.length; ) {
    if (alike(expected[i]!, heard[j]!) && best[i]![j] === best[i + 1]![j + 1]! + 1) {
      said[i++] = true
      j++
    } else if (best[i + 1]![j]! >= best[i]![j + 1]!) i++
    else j++
  }
  return said
}

export interface SaidComparison {
  /** It sounds the same as the sentence. Not the same is not wrong: a meaning can be said in several ways. */
  same: boolean
  /** For each character of the sentence (Korean: each word), whether it was said, in order. */
  said: boolean[]
}

const withoutTone = (syllable: string) => syllable.normalize('NFD').replace(/[\u0300\u0301\u0304\u030c]/g, '').normalize('NFC').toLowerCase()

/** What was recognized against the sentence, by sound and without tones: 他 and 她 are the same, and the recognizer does not check tones. */
export async function compareSaid(text: string, sentence: LessonSentence): Promise<SaidComparison> {
  const all = sentence.words.map((word) => word.text).join('')
  return HANGUL.test(all) ? compareKorean(text, all) : compareChinese(text, sentence)
}

/** A letter, number or symbol is said, whatever its script: leaving one out must never make two sentences the same. */
const SPOKEN = /[\p{L}\p{N}\p{S}]/u

interface Sound {
  char: string
  sound?: string | undefined
  /** It was written as a digit: 2 is 二 or 两. */
  digit: boolean
  /** Which character of the sentence it is, for hanzi the lesson writes. */
  index?: number
}

/** The characters to compare, numbers in hanzi and Latin letters one by one. */
function chineseSounds(text: string, read: (hanzi: string) => string[]): Sound[] {
  const sounds: Sound[] = []
  let index = 0
  // Kept whole for the year and the percent, which look at their neighbours
  for (const part of text.split(/(\d+%|\d{4}(?=年)|\d+)/)) {
    const digit = /^\d/.test(part)
    const year = digit && part.length === 4 && text.includes(`${part}年`)
    for (const char of digit ? hanziNumbers(year ? `${part}年` : part).slice(0, year ? -1 : undefined) : part)
      if (SPOKEN.test(char)) sounds.push({ char: char.toLowerCase(), digit, ...(!digit && isHan(char) && { index: index++ }) })
  }
  const syllables = read(sounds.filter(({ char }) => isHan(char)).map(({ char }) => char).join(''))
  let at = 0
  return sounds.map((one) => (isHan(one.char) ? { ...one, sound: syllables[at++] } : one))
}

const isTwo = ({ char }: Sound) => char === '二' || char === '两'
const soundAlike = (a: Sound, b: Sound) => a.char === b.char || (a.sound !== undefined && a.sound === b.sound) || ((a.digit || b.digit) && isTwo(a) && isTwo(b))

async function compareChinese(text: string, sentence: LessonSentence): Promise<SaidComparison> {
  // Heavy with its dictionary: only here, when it is needed
  const { pinyin } = await import('pinyin-pro')
  const read = (hanzi: string) => pinyin(hanzi, { toneType: 'none', type: 'array' }).map(withoutTone)
  // The lesson's own pinyin goes before the dictionary's: it knows which reading is meant
  const written = sentence.words.flatMap((word) => {
    const hanzi = [...word.text].filter(isHan)
    const syllables = splitSyllables(word.pinyin ?? '').map(withoutTone)
    return hanzi.map((_, i) => (syllables.length === hanzi.length ? syllables[i] : undefined))
  })
  const expected = chineseSounds(sentence.words.map((word) => word.text).join(''), read).map((one) => (one.index === undefined ? one : { ...one, sound: written[one.index] ?? one.sound }))
  const heard = chineseSounds(text, read)
  const matched = inOrder(expected, heard, soundAlike)
  return { same: expected.length === heard.length && matched.every(Boolean), said: expected.flatMap(({ index }, i) => (index === undefined ? [] : [matched[i]!])) }
}

function compareKorean(text: string, all: string): SaidComparison {
  const spoken = (part: string) => [...part.toLowerCase()].filter((char) => SPOKEN.test(char))
  const tries = koreanReadings(all).flatMap((sentence) => {
    const words = sentence.split(/\s+/).map((word) => ({ chars: spoken(word), korean: HANGUL.test(word) }))
    const expected = words.flatMap(({ chars }) => chars)
    return koreanReadings(text).map((reading) => {
      const heard = spoken(reading)
      const matched = inOrder(expected, heard, (a, b) => a === b)
      let at = 0
      const said = words.map(({ chars }) => matched.slice(at, (at += chars.length)).every(Boolean))
      return { same: expected.length === heard.length && matched.every(Boolean), said: said.filter((_, i) => words[i]!.korean) }
    })
  })
  return tries.find(({ same }) => same) ?? tries.toSorted((a, b) => b.said.filter(Boolean).length - a.said.filter(Boolean).length)[0]!
}
