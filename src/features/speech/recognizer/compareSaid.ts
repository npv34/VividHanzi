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

/** The recognizer writes numbers in digits; the lessons write what is said. A year is said digit by digit. */
export const hanziNumbers = (text: string): string =>
  text.replace(/(\d{4})(?=年)/g, (year) => [...year].map((digit) => DIGITS[Number(digit)]!).join('')).replace(/\d+/g, hanziNumber)

const SINO = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구']
const NATIVE = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉']
const NATIVE_TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔']

/** Korean counts in two ways, and the digits do not tell which was said: both. */
function koreanNumbers(text: string): string[] {
  const sino = (n: number) => (n >= 20 ? SINO[Math.floor(n / 10)]! : '') + (n >= 10 ? '십' : '') + SINO[n % 10]!
  const native = (n: number) => (n === 20 ? '스무' : NATIVE_TENS[Math.floor(n / 10)]! + NATIVE[n % 10]!)
  return [sino, native].map((say) => text.replace(/\d+/g, (digits) => (Number(digits) > 0 && Number(digits) < 100 ? say(Number(digits)) : digits)))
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

async function compareChinese(text: string, sentence: LessonSentence): Promise<SaidComparison> {
  // Heavy with its dictionary: only here, when it is needed
  const { pinyin } = await import('pinyin-pro')
  const read = (hanzi: string) => pinyin(hanzi, { toneType: 'none', type: 'array' }).map(withoutTone)
  const sounds = (hanzi: string, syllables: readonly string[]) => [...hanzi].map((char, i) => ({ char, sound: syllables[i] }))
  const expected = sentence.words.flatMap((word) => {
    const hanzi = [...word.text].filter(isHan).join('')
    const syllables = splitSyllables(word.pinyin ?? '').map(withoutTone)
    return sounds(hanzi, syllables.length === [...hanzi].length ? syllables : read(hanzi))
  })
  const hanzi = [...hanziNumbers(text)].filter(isHan).join('')
  const heard = sounds(hanzi, read(hanzi))
  const said = inOrder(expected, heard, (a, b) => a.char === b.char || (a.sound !== undefined && a.sound === b.sound))
  return { same: expected.length === heard.length && said.every(Boolean), said }
}

function compareKorean(text: string, all: string): SaidComparison {
  const words = all.split(/\s+/).map((word) => [...word].filter((char) => HANGUL.test(char))).filter((word) => word.length > 0)
  const expected = words.flat()
  const tries = koreanNumbers(text).map((variant) => {
    const heard = [...variant].filter((char) => HANGUL.test(char))
    const blocks = inOrder(expected, heard, (a, b) => a === b)
    let at = 0
    const said = words.map((word) => blocks.slice(at, (at += word.length)).every(Boolean))
    return { same: expected.length === heard.length && blocks.every(Boolean), said }
  })
  return tries.find(({ same }) => same) ?? tries.toSorted((a, b) => b.said.filter(Boolean).length - a.said.filter(Boolean).length)[0]!
}
