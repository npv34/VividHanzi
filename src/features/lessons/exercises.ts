import { removeToneMarks } from '../../lib/pinyin.ts'
import { sample, shuffle, type RandomFn } from '../../lib/random.ts'
import { getSyllableTone, splitSyllables } from '../../lib/tones.ts'
import { getStudyItemId, type StudyItem } from '../dictionary/studyItem.ts'
import { CHOICE_OPTION_COUNT, pickDistractors, sharesReading } from '../practice/choiceExercises.ts'
import { WORD_IMAGES } from '../../data/wordImages.ts'
import type { LessonSentence } from '../content/course.ts'
import { pickLocalized } from '../content/localized.ts'
import { getToneReading } from '../practice/toneExercises.ts'
import type { LessonExercise } from './types.ts'

import { STUDY_TEXT, STUDY_WORD, textLanguage } from '../../languages/script.ts'

const MIN_TILES = 2
const MAX_TILES = 12
const MAX_EXTRA_TILES = 2

/** Words of the sentence written in hanzi or Hangul (punctuation is not a tile). */
function hanTexts(sentence: LessonSentence): string[] {
  return sentence.words.map((word) => word.text).filter((text) => STUDY_TEXT.test(text))
}

/** Hear a word, pick its hanzi. Distractors follow the hanzi-choice rules. */
export function buildListenChoice(
  item: StudyItem,
  pool: readonly StudyItem[],
  random: RandomFn,
  /** Looked through before `pool`, in order. */
  preferred: readonly (readonly StudyItem[])[] = [],
): LessonExercise | null {
  // Homophones are excluded: the audio would fit two options.
  const distractors = [...preferred, pool].reduce<StudyItem[]>(
    (chosen, from) => (chosen.length === CHOICE_OPTION_COUNT - 1 ? chosen : pickDistractors('hanzi-choice', item, shuffle(from, random), sharesReading, chosen)),
    [],
  )
  if (distractors.length !== CHOICE_OPTION_COUNT - 1) return null
  return { type: 'listen-choice', item, options: shuffle([item, ...distractors], random) }
}

/** Said alike: two third tones in a row are said 2-3, so hearing 2-3 the learner could not tell them apart. */
const SAID_AS_2_3 = '3-3'

/**
 * The tones of a two-syllable Chinese word, such as '3-4' (5 is neutral); undefined for the rest. Words whose tones
 * change when said are left out: 3-3 (said 2-3), and those with 不 or 一, whose tone follows the next one.
 */
export function tonePairOf(item: StudyItem): string | undefined {
  const { hanzi } = item.entry
  const reading = textLanguage(hanzi) === 'zh' ? getToneReading(item) : undefined
  if (!reading || Array.from(hanzi).length !== 2 || /[不一]/u.test(hanzi)) return undefined
  const tones = splitSyllables(reading).map(getSyllableTone)
  if (tones.length !== 2 || tones.some((tone) => tone === undefined) || tones[0] === 5) return undefined
  const pair = tones.join('-')
  return pair === SAID_AS_2_3 ? undefined : pair
}

/** Hear a word, pick its tones among pairs that differ from them in one syllable. */
export function buildListenTones(item: StudyItem, random: RandomFn): LessonExercise | null {
  const answer = tonePairOf(item)
  if (!answer) return null
  const [first, second] = answer.split('-').map(Number) as [number, number]
  const others = [
    ...[1, 2, 3, 4].map((tone) => `${tone}-${second}`),
    ...[1, 2, 3, 4, 5].map((tone) => `${first}-${tone}`),
  ].filter((pair) => pair !== answer && pair !== SAID_AS_2_3)
  return { type: 'listen-tones', item, answer, options: shuffle([answer, ...sample(others, CHOICE_OPTION_COUNT - 1, random)], random) }
}

/** Longer sentences are hard to keep in mind and slow to type. */
const MAX_DICTATION_SYMBOLS = 12

/** Hear a sentence of a lesson, type it. */
export function buildDictation(sentence: LessonSentence): LessonExercise | null {
  const length = Array.from(hanTexts(sentence).join('')).length
  return length >= MIN_TILES && length <= MAX_DICTATION_SYMBOLS ? { type: 'dictation', sentence } : null
}

const studyText = (text: string) => Array.from(text).filter((symbol) => STUDY_TEXT.test(symbol)).join('')
/** Letters only: no tone marks or numbers, spaces or punctuation; ü typed as u or v. */
const pinyinLetters = (text: string) =>
  removeToneMarks(text.toLowerCase())
    .replace(/[üv]/gu, 'u')
    .replace(/[^a-z]/gu, '')

/**
 * The sentence was typed right: its characters (punctuation and spaces aside) or, when every word has its pinyin,
 * that pinyin with or without tones (most phones have no Chinese keyboard).
 */
export function isDictationCorrect(sentence: LessonSentence, typed: string): boolean {
  if (STUDY_TEXT.test(typed)) return studyText(typed) === studyText(hanTexts(sentence).join(''))
  const words = sentence.words.filter((word) => STUDY_TEXT.test(word.text))
  if (words.some((word) => !word.pinyin)) return false
  const letters = pinyinLetters(typed)
  return letters !== '' && letters === pinyinLetters(words.map((word) => word.pinyin).join(''))
}

/** 他, 她 and 它 are said alike, and so are two sentences with the same pinyin. */
function isSaidAlike(a: LessonSentence, b: LessonSentence): boolean {
  const heard = (sentence: LessonSentence) => hanTexts(sentence).join('').replace(/[她它]/gu, '他')
  const reading = (sentence: LessonSentence) => {
    const words = sentence.words.filter((word) => STUDY_TEXT.test(word.text))
    return words.every((word) => word.pinyin) ? words.map((word) => word.pinyin).join('').toLowerCase().replace(/\s/gu, '') : undefined
  }
  return heard(a) === heard(b) || (reading(a) !== undefined && reading(a) === reading(b))
}

/** Hear a sentence, pick its meaning among those of `others`, looked through group by group, the nearest first. */
export function buildListenMeaning(sentence: LessonSentence, others: readonly (readonly LessonSentence[])[], random: RandomFn): LessonExercise | null {
  // Told apart in both languages: the learner may read either
  const meaningsOf = ({ translation }: LessonSentence) => (['vi', 'en'] as const).map((language) => pickLocalized(translation, language).trim().toLowerCase())
  const chosen = [sentence]
  if (meaningsOf(sentence)[0] === '') return null
  for (const other of others.flatMap((group) => shuffle(group, random))) {
    if (chosen.length === CHOICE_OPTION_COUNT) break
    const meanings = meaningsOf(other)
    if (meanings[0] === '' || isSaidAlike(sentence, other) || chosen.some((one) => meaningsOf(one).some((text, i) => text === meanings[i]))) continue
    chosen.push(other)
  }
  if (chosen.length < CHOICE_OPTION_COUNT) return null
  return { type: 'listen-meaning', sentence, options: shuffle(chosen.map(({ translation }) => translation), random) }
}

/** Hear and read a word, pick its picture. Needs 4 pictured items, no two sharing a picture (晴 and 太阳 are both the sun). */
export function buildPictureChoice(item: StudyItem, pool: readonly StudyItem[], random: RandomFn): LessonExercise | null {
  const answerCode = WORD_IMAGES[item.entry.hanzi]
  if (answerCode === undefined) return null
  const codes = new Set([answerCode])
  const distractors: StudyItem[] = []
  for (const other of shuffle(pool, random)) {
    const code = WORD_IMAGES[other.entry.hanzi]
    if (code === undefined || codes.has(code)) continue
    codes.add(code)
    distractors.push(other)
    if (distractors.length === CHOICE_OPTION_COUNT - 1) return { type: 'picture-choice', item, options: shuffle([item, ...distractors], random) }
  }
  return null
}

export function buildSentenceOrder(
  sentence: LessonSentence,
  extraTiles: readonly string[],
  random: RandomFn,
  listen: boolean,
): LessonExercise | null {
  const real = hanTexts(sentence)
  if (real.length < MIN_TILES || real.length > MAX_TILES) return null
  const taken = new Set(real)
  const joined = real.join('')
  const extras: string[] = []
  for (const text of shuffle(extraTiles, random)) {
    if (extras.length === MAX_EXTRA_TILES) break
    // An overlapping tile ("你好" vs 你 + 好) would give a second way to spell the sentence.
    if (!STUDY_TEXT.test(text) || taken.has(text) || joined.includes(text) || real.some((tile) => text.includes(tile))) continue
    taken.add(text)
    extras.push(text)
  }
  return { type: 'sentence-order', sentence, tiles: shuffle([...real, ...extras], random), listen }
}

/** Graded on the joined text, so swapping two identical tiles is still correct. */
export function isSentenceOrderCorrect(
  exercise: Extract<LessonExercise, { type: 'sentence-order' }>,
  picked: readonly string[],
): boolean {
  return picked.join('') === hanTexts(exercise.sentence).join('')
}

export function buildFillBlank(
  sentence: LessonSentence,
  candidateWords: readonly string[],
  random: RandomFn,
): LessonExercise | null {
  const answer = sentence.blank === undefined ? undefined : sentence.words[sentence.blank]?.text
  // A blank like 嗯， would differ from the distractors only by punctuation.
  if (!answer || !STUDY_WORD.test(answer)) return null
  const distractors = [...new Set(shuffle(candidateWords, random).filter((text) => text !== answer && STUDY_TEXT.test(text)))]
  if (distractors.length < CHOICE_OPTION_COUNT - 1) return null
  const options = shuffle([answer, ...distractors.slice(0, CHOICE_OPTION_COUNT - 1)], random)
  return { type: 'fill-blank', sentence, options, answer }
}

/** Option is a StudyItem (listen-choice), a text (fill-blank) or an index (comprehension, listen-meaning). */
export function isChoiceCorrect(
  exercise: Exclude<LessonExercise, { type: 'sentence-order' | 'dictation' }>,
  choice: StudyItem | string | number,
): boolean {
  switch (exercise.type) {
    case 'listen-choice':
    case 'picture-choice':
      return typeof choice === 'object' && getStudyItemId(choice) === getStudyItemId(exercise.item)
    case 'fill-blank':
    case 'listen-tones':
      return choice === exercise.answer
    case 'listen-meaning':
      return typeof choice === 'number' && exercise.options[choice] === exercise.sentence.translation
    case 'comprehension':
      return choice === exercise.question.answer
  }
}
