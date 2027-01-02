import type { LocalizedText } from '../content/types.ts'
import { shuffle, type RandomFn } from '../../lib/random.ts'
import { GROUPS, isFinal, letterText, type HangulGroup } from './groups.ts'
import { romanizeKorean } from '../speech/pronunciation/koreanTarget.ts'

export interface HangulLetter {
  kind: 'consonant' | 'vowel' | 'final'
  /** In Latin letters (Revised Romanization), where it is said. */
  sound: string
  /** The syllable it is heard in: a consonant cannot be said alone. */
  example: string
  /** How to say it, for the ear of the learner. */
  hint: LocalizedText
}

const consonant = (sound: string, example: string, vi: string, en: string): HangulLetter => ({ kind: 'consonant', sound, example, hint: { vi, en } })
const vowel = (sound: string, example: string, vi: string, en: string): HangulLetter => ({ kind: 'vowel', sound, example, hint: { vi, en } })

const final = (sound: string, example: string, vi: string, en: string): HangulLetter => ({ kind: 'final', sound, example, hint: { vi, en } })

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
  '-ㄱ': final('k', '악', 'Như "c" trong "ác": chặn hơi, không bật ra. ㅋ và ㄲ ở cuối cũng đọc vậy.', 'A "k" cut short, with no air. ㅋ and ㄲ are said the same here.'),
  '-ㄴ': final('n', '안', 'Như "n" trong "an".', 'Like "n" in "on".'),
  '-ㄷ': final('t', '앋', 'Như "t" trong "át": chặn hơi, không bật ra. ㅅ, ㅆ, ㅈ, ㅊ, ㅌ ở cuối cũng đọc vậy.', 'A "t" cut short, with no air. ㅅ, ㅆ, ㅈ, ㅊ and ㅌ are said the same here.'),
  '-ㄹ': final('l', '알', 'Như "l", đầu lưỡi giữ ở nướu trên.', 'Like "l", the tip of the tongue held up.'),
  '-ㅁ': final('m', '암', 'Như "m" trong "am", khép môi.', 'Like "m" in "arm", lips closed.'),
  '-ㅂ': final('p', '압', 'Như "p" trong "áp": khép môi, không bật ra. ㅍ ở cuối cũng đọc vậy.', 'A "p" cut short, with no air. ㅍ is said the same here.'),
  '-ㅇ': final('ng', '앙', 'Như "ng" trong "ang". Ở đầu âm tiết chữ này không đọc, ở cuối thì có.', 'Like "ng" in "song". Silent at the start of a syllable, heard at its end.'),
}

// The order of Unicode's syllable blocks
const LEADS = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ']
const VOWELS = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ']
const FINALS = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ']
const FIRST_BLOCK = 0xac00

/** `final` as in LETTERS ("-ㄱ") or as written. */
export const syllable = (lead: string, vowel: string, final = ''): string =>
  String.fromCodePoint(FIRST_BLOCK + (LEADS.indexOf(lead) * VOWELS.length + VOWELS.indexOf(vowel)) * FINALS.length + FINALS.indexOf(letterText(final)))

/** The letters put one after the other, as the syllable they make; as they are while they make none. */
export function compose(letters: readonly string[]): string {
  const [lead = '', vowel = '', final = ''] = letters.map(letterText)
  return letters.length >= 2 && letters.length <= 3 && LEADS.includes(lead) && VOWELS.includes(vowel) && FINALS.includes(final) ? syllable(lead, vowel, final) : letters.map(letterText).join(' ')
}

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
  return LEADS[Math.floor(block / (VOWELS.length * FINALS.length))]! + spokenVowel(VOWELS[Math.floor(block / FINALS.length) % VOWELS.length]!) + FINALS[block % FINALS.length]!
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
  parts?: readonly string[]
}

export type HangulStep =
  | { kind: 'letter' | 'write'; letter: string }
  | { kind: 'question'; question: HangulQuestion }
  /** Put the syllable together from its letters, among others. */
  | { kind: 'compose'; answer: string; parts: readonly string[]; tiles: string[]; heard: boolean }
  /** Pair each letter with its sound. */
  | { kind: 'match'; letters: string[]; sounds: string[] }

/** The letters a step asks about: what the learner knows of them changes with the answer. */
export const lettersOf = (step: HangulStep): readonly string[] =>
  step.kind === 'question' ? (step.question.parts ?? [step.question.answer]) : step.kind === 'compose' ? step.parts : step.kind === 'match' ? step.letters : []

/** What a letter or syllable is shown as in Latin letters. */
export const latinOf = (text: string): string => (LETTERS[text] ? LETTERS[text].sound || '–' : romanizeKorean(text))

const OPTIONS = 4
const SYLLABLES = 2
const COMPOSED = 2
const PAIRS = 4
const MIN_PAIRS = 3
const TILES = 5

export interface HangulDeps {
  canSpeak: boolean
  random: RandomFn
  /** Letters the learner has met: syllables are made of these and of the letters asked about. */
  known: readonly string[]
}

/** The questions on `targets`, mixed: one about each letter, pairs to match, syllables to pick and to put together. */
function questionsOn(targets: readonly string[], { canSpeak, random, known: met }: HangulDeps): HangulStep[] {
  const known = [...new Set([...met, ...targets])]
  const all = Object.keys(LETTERS)
  const ofKind = (list: readonly string[], kind: HangulLetter['kind']) => list.filter((letter) => LETTERS[letter]?.kind === kind)

  const pick = (answer: string, near: readonly string[], far: readonly string[]): string[] => {
    const options = [answer]
    // Those the learner knows first; the others only to make four
    for (const option of [...shuffle(near, random), ...shuffle(far, random)]) {
      if (options.length === OPTIONS) break
      if (!options.some((chosen) => soundAlike(chosen, option))) options.push(option)
    }
    return shuffle(options, random)
  }

  const finals = ofKind(targets, 'final')
  const alone = targets.filter((letter) => !isFinal(letter))
  const letters = alone.map((letter, index): HangulStep => {
    const { kind } = LETTERS[letter]!
    const heard = canSpeak && index % 2 === 0
    return { kind: 'question', question: { kind: heard ? 'hear' : 'sound', answer: letter, options: pick(letter, ofKind(known, kind), ofKind(all, kind)), heard } }
  })

  // A final is asked in a syllable, among the same syllable with other ends. ㄱ and ㅏ for someone who met no other letter
  const or = (list: string[], fallback: string) => (list.length > 0 ? list : [fallback])
  const leads = ofKind(known, 'consonant')
  const vowels = ofKind(known, 'vowel')
  const before = (): [string, string] => [shuffle(or(leads, 'ㄱ'), random)[0]!, shuffle(or(vowels, 'ㅏ'), random)[0]!]
  const ends = finals.map((final): HangulStep => {
    const [lead, vowel] = before()
    const answer = syllable(lead, vowel, final)
    return { kind: 'question', question: { kind: 'syllable', answer, options: pick(answer, ofKind(all, 'final').map((other) => syllable(lead, vowel, other)), []), heard: canSpeak, parts: [lead, vowel, final] } }
  })

  const pairs = leads.flatMap((lead) => vowels.map((vowel): [string, string] => [lead, vowel]))
  const withTarget = shuffle(pairs.filter((pair) => pair.some((letter) => targets.includes(letter))), random)
  const syllables = withTarget.slice(0, SYLLABLES).map((parts): HangulStep => {
    const [lead, vowel] = parts
    // One letter off: both letters must be read
    const near = pairs.filter(([l, v]) => (l === lead) !== (v === vowel)).map(([l, v]) => syllable(l, v))
    return { kind: 'question', question: { kind: 'syllable', answer: syllable(lead, vowel), options: pick(syllable(lead, vowel), near, pairs.map(([l, v]) => syllable(l, v))), heard: canSpeak, parts } }
  })

  const toCompose: readonly (readonly string[])[] = finals.length > 0 ? shuffle(finals, random).slice(0, COMPOSED).map((final) => [...before(), final]) : withTarget.slice(SYLLABLES, SYLLABLES + COMPOSED)
  const composed = toCompose.map((parts): HangulStep => {
    const tiles = [...parts]
    for (const letter of shuffle(known.filter((letter) => !isFinal(letter)), random)) {
      if (tiles.length === TILES) break
      // Nothing that could stand in for a right one: the same letter, or one said the same
      if (!tiles.some((tile) => letterText(tile) === letter || soundAlike(letterText(tile), letter))) tiles.push(letter)
    }
    return { kind: 'compose', answer: compose(parts), parts, tiles: shuffle(tiles, random), heard: canSpeak }
  })

  const matched: string[] = []
  for (const letter of [...shuffle(alone, random), ...shuffle(known.filter((one) => !isFinal(one)), random)]) {
    if (matched.length < PAIRS && !matched.some((one) => soundAlike(one, letter) || latinOf(one) === latinOf(letter))) matched.push(letter)
  }
  const match: HangulStep[] = alone.length > 0 && matched.length >= MIN_PAIRS ? [{ kind: 'match', letters: matched, sounds: shuffle(matched, random) }] : []

  return shuffle([...letters, ...ends, ...match, ...syllables, ...composed], random)
}

/** Every letter of the groups up to this one: what someone who follows their order has met. */
export const lettersUpTo = (group: HangulGroup): string[] => GROUPS.slice(0, GROUPS.indexOf(group) + 1).flatMap(({ letters }) => letters)

/** Each letter to see, hear and write, then the questions on them. */
export const buildHangulSteps = (group: HangulGroup, deps: Omit<HangulDeps, 'known'> & { known?: readonly string[] }): HangulStep[] => [
  ...group.letters.flatMap((letter): HangulStep[] => [{ kind: 'letter', letter }, { kind: 'write', letter }]),
  ...questionsOn(group.letters, { ...deps, known: deps.known ?? lettersUpTo(group) }),
]

/** Questions only, on letters met before. */
export const buildLetterReview = (letters: readonly string[], deps: HangulDeps): HangulStep[] => questionsOn(letters, deps)
