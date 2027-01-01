import type { LocalizedText } from '../content/types.ts'
import { shuffle, type RandomFn } from '../../lib/random.ts'
import { romanizeKorean } from '../speech/pronunciation/koreanTarget.ts'

export interface HangulLetter {
  kind: 'consonant' | 'vowel'
  /** In Latin letters (Revised Romanization), at the start of a syllable. */
  sound: string
  /** The syllable it is heard in: a consonant cannot be said alone. */
  example: string
  /** How to say it, for the ear of the learner. */
  hint: LocalizedText
}

const consonant = (sound: string, example: string, vi: string, en: string): HangulLetter => ({ kind: 'consonant', sound, example, hint: { vi, en } })
const vowel = (sound: string, example: string, vi: string, en: string): HangulLetter => ({ kind: 'vowel', sound, example, hint: { vi, en } })

export const LETTERS: Record<string, HangulLetter> = {
  ㅏ: vowel('a', '아', 'Như "a" trong "ba".', 'Like "a" in "father".'),
  ㅓ: vowel('eo', '어', 'Như "o" trong "lo", môi không tròn.', 'Like "u" in "cup", further back.'),
  ㅗ: vowel('o', '오', 'Như "ô" trong "cô".', 'Like "o" in "go", without the glide.'),
  ㅜ: vowel('u', '우', 'Như "u" trong "thu".', 'Like "oo" in "moon".'),
  ㅡ: vowel('eu', '으', 'Như "ư" trong "thư".', 'Say "oo" with your lips spread.'),
  ㅣ: vowel('i', '이', 'Như "i" trong "đi".', 'Like "ee" in "see".'),
  ㄱ: consonant('g', '가', 'Giữa "g" và "k", nhẹ.', 'Between "g" and "k", soft.'),
  ㄴ: consonant('n', '나', 'Như "n".', 'Like "n".'),
  ㄷ: consonant('d', '다', 'Giữa "đ" và "t", nhẹ.', 'Between "d" and "t", soft.'),
  ㄹ: consonant('r', '라', 'Giữa "r" và "l", lưỡi chạm nhẹ một lần.', 'Between "r" and "l", one light tap of the tongue.'),
  ㅁ: consonant('m', '마', 'Như "m".', 'Like "m".'),
  ㅂ: consonant('b', '바', 'Giữa "b" và "p", nhẹ.', 'Between "b" and "p", soft.'),
  ㅅ: consonant('s', '사', 'Như "x" trong "xa".', 'Like "s", lighter.'),
  ㅇ: consonant('', '아', 'Đứng đầu âm tiết thì không đọc; đứng cuối đọc là "ng".', 'Silent at the start of a syllable, "ng" at its end.'),
  ㅈ: consonant('j', '자', 'Giữa "gi" và "ch", nhẹ.', 'Between "j" and "ch", soft.'),
  ㅑ: vowel('ya', '야', 'Như "ia" đọc nhanh: "i-a".', 'Like "ya" in "yard".'),
  ㅕ: vowel('yeo', '여', 'Thêm "i" ngắn trước ㅓ.', 'A short "y" before ㅓ.'),
  ㅛ: vowel('yo', '요', 'Thêm "i" ngắn trước ㅗ.', 'Like "yo" in "yoga".'),
  ㅠ: vowel('yu', '유', 'Thêm "i" ngắn trước ㅜ.', 'Like "you".'),
  ㅊ: consonant('ch', '차', 'Như "ch", bật hơi mạnh.', 'Like "ch", with a puff of air.'),
  ㅋ: consonant('k', '카', 'Như "k", bật hơi mạnh.', 'Like "k", with a puff of air.'),
  ㅌ: consonant('t', '타', 'Như "th" trong "tha".', 'Like "t", with a puff of air.'),
  ㅍ: consonant('p', '파', 'Như "p", bật hơi mạnh.', 'Like "p", with a puff of air.'),
  ㅎ: consonant('h', '하', 'Như "h".', 'Like "h".'),
  ㅐ: vowel('ae', '애', 'Như "e" trong "xe".', 'Like "e" in "bed".'),
  ㅔ: vowel('e', '에', 'Ngày nay đọc gần như ㅐ; phân biệt khi viết.', 'Said almost like ㅐ today; they differ in writing.'),
  ㅒ: vowel('yae', '얘', 'Thêm "i" ngắn trước ㅐ.', 'A short "y" before ㅐ.'),
  ㅖ: vowel('ye', '예', 'Thêm "i" ngắn trước ㅔ.', 'A short "y" before ㅔ.'),
  ㅘ: vowel('wa', '와', 'Như "oa" trong "hoa".', 'Like "wa" in "want".'),
  ㅙ: vowel('wae', '왜', 'Như "oe" trong "khoe".', 'Like "we" in "wet".'),
  ㅚ: vowel('oe', '외', 'Ngày nay đọc gần như ㅙ.', 'Said almost like ㅙ today.'),
  ㅝ: vowel('wo', '워', 'Đọc nhanh "u" rồi ㅓ.', 'Like "wo" in "wonder".'),
  ㅞ: vowel('we', '웨', 'Ngày nay đọc gần như ㅙ.', 'Said almost like ㅙ today.'),
  ㅟ: vowel('wi', '위', 'Như "uy" trong "huy".', 'Like "we".'),
  ㅢ: vowel('ui', '의', 'Đọc nhanh "ư" rồi "i".', 'ㅡ then ㅣ, quickly.'),
  ㄲ: consonant('kk', '까', 'Như "c" trong "cá", căng họng, không bật hơi.', 'A tight "k", with no air.'),
  ㄸ: consonant('tt', '따', 'Như "t" trong "ta", căng họng, không bật hơi.', 'A tight "t", with no air.'),
  ㅃ: consonant('pp', '빠', 'Như "p" căng, không bật hơi.', 'A tight "p", with no air.'),
  ㅆ: consonant('ss', '싸', 'Như "x" nhưng căng và mạnh hơn.', 'A tight, strong "s".'),
  ㅉ: consonant('jj', '짜', 'Như "ch" trong "cha", căng họng, không bật hơi.', 'A tight "j", with no air.'),
}

export interface HangulGroup {
  /** Saved in the progress: never changes. */
  id: string
  title: LocalizedText
  letters: readonly string[]
}

/** Vowels first: they can be said alone. Each later group can be put together with what came before. */
export const GROUPS: readonly HangulGroup[] = [
  { id: 'vowels-1', title: { vi: 'Nguyên âm cơ bản', en: 'Basic vowels' }, letters: ['ㅏ', 'ㅓ', 'ㅗ', 'ㅜ', 'ㅡ', 'ㅣ'] },
  { id: 'consonants-1', title: { vi: 'Phụ âm 1', en: 'Consonants 1' }, letters: ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ'] },
  { id: 'consonants-2', title: { vi: 'Phụ âm 2', en: 'Consonants 2' }, letters: ['ㅂ', 'ㅅ', 'ㅇ', 'ㅈ'] },
  { id: 'vowels-2', title: { vi: 'Nguyên âm có "y"', en: 'Vowels with "y"' }, letters: ['ㅑ', 'ㅕ', 'ㅛ', 'ㅠ'] },
  { id: 'consonants-3', title: { vi: 'Phụ âm bật hơi', en: 'Consonants with air' }, letters: ['ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'] },
  { id: 'vowels-3', title: { vi: 'Nguyên âm ghép 1', en: 'Combined vowels 1' }, letters: ['ㅐ', 'ㅔ', 'ㅒ', 'ㅖ'] },
  { id: 'vowels-4', title: { vi: 'Nguyên âm ghép 2', en: 'Combined vowels 2' }, letters: ['ㅘ', 'ㅙ', 'ㅚ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅢ'] },
  { id: 'consonants-4', title: { vi: 'Phụ âm căng', en: 'Tight consonants' }, letters: ['ㄲ', 'ㄸ', 'ㅃ', 'ㅆ', 'ㅉ'] },
]

// The order of Unicode's syllable blocks
const LEADS = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ']
const VOWELS = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ']
const FINALS = 28
const FIRST_BLOCK = 0xac00

export const syllable = (lead: string, vowel: string): string => String.fromCodePoint(FIRST_BLOCK + (LEADS.indexOf(lead) * VOWELS.length + VOWELS.indexOf(vowel)) * FINALS)

/** Vowels most Koreans say the same today: never options beside each other. */
const SAME_TODAY = [
  ['ㅐ', 'ㅔ'],
  ['ㅒ', 'ㅖ'],
  ['ㅙ', 'ㅚ', 'ㅞ'],
]
const spokenVowel = (vowel: string) => SAME_TODAY.find((same) => same.includes(vowel))?.[0] ?? vowel
const spoken = (text: string): string => {
  const block = text.codePointAt(0)! - FIRST_BLOCK
  if (block < 0 || block >= 11_172) return spokenVowel(text)
  return LEADS[Math.floor(block / (VOWELS.length * FINALS))]! + spokenVowel(VOWELS[Math.floor(block / FINALS) % VOWELS.length]!)
}
/** Two letters, or two syllables, that an ear cannot tell apart. */
export const soundAlike = (a: string, b: string): boolean => spoken(a) === spoken(b)

export interface HangulQuestion {
  /** `hear`: which letter is it; `sound`: how is this letter said; `syllable`: which one is it. */
  kind: 'hear' | 'sound' | 'syllable'
  answer: string
  options: string[]
  /** Asked by ear; else by its Latin letters. */
  heard: boolean
  /** The letters of a syllable. */
  parts?: [lead: string, vowel: string]
}

export type HangulStep = { kind: 'letter' | 'write'; letter: string } | { kind: 'question'; question: HangulQuestion }

/** What a letter or syllable is shown as in Latin letters. */
export const latinOf = (text: string): string => (LETTERS[text] ? LETTERS[text].sound || '–' : romanizeKorean(text))

const OPTIONS = 4
const SYLLABLES = 4

/** Each letter to see, hear and write, then the questions: one about each letter, and syllables made with them. */
export function buildHangulSteps(group: HangulGroup, { canSpeak, random }: { canSpeak: boolean; random: RandomFn }): HangulStep[] {
  const known = GROUPS.slice(0, GROUPS.indexOf(group) + 1).flatMap(({ letters }) => letters)
  const all = Object.keys(LETTERS)

  const pick = (answer: string, near: readonly string[], far: readonly string[]): string[] => {
    const options = [answer]
    // Those the learner knows first; the others only to make four
    for (const option of [...shuffle(near, random), ...shuffle(far, random)]) {
      if (options.length === OPTIONS) break
      if (!options.some((chosen) => soundAlike(chosen, option))) options.push(option)
    }
    return shuffle(options, random)
  }

  const letters = group.letters.map((letter, index): HangulQuestion => {
    const sameKind = (list: readonly string[]) => list.filter((other) => LETTERS[other]!.kind === LETTERS[letter]!.kind)
    const heard = canSpeak && index % 2 === 0
    return { kind: heard ? 'hear' : 'sound', answer: letter, options: pick(letter, sameKind(known), sameKind(all)), heard }
  })

  const isNew = (letter: string) => group.letters.includes(letter)
  const leads = known.filter((letter) => LETTERS[letter]!.kind === 'consonant')
  const vowels = known.filter((letter) => LETTERS[letter]!.kind === 'vowel')
  const pairs = leads.flatMap((lead) => vowels.map((vowel): [string, string] => [lead, vowel]))
  const syllables = shuffle(pairs.filter((pair) => pair.some(isNew)), random)
    .slice(0, SYLLABLES)
    .map((parts): HangulQuestion => {
      const [lead, vowel] = parts
      // One letter off: both letters must be read
      const near = pairs.filter(([l, v]) => (l === lead) !== (v === vowel)).map(([l, v]) => syllable(l, v))
      return { kind: 'syllable', answer: syllable(lead, vowel), options: pick(syllable(lead, vowel), near, pairs.map(([l, v]) => syllable(l, v))), heard: canSpeak, parts }
    })

  return [
    ...group.letters.flatMap((letter): HangulStep[] => [{ kind: 'letter', letter }, { kind: 'write', letter }]),
    ...[...shuffle(letters, random), ...syllables].map((question): HangulStep => ({ kind: 'question', question })),
  ]
}

/** Where the finished groups are kept in the course progress, which already follows the learner to other devices. No course can have this name: "~" is not allowed in theirs. */
export const HANGUL_PROGRESS = '~hangul'
