import { shuffle, type RandomFn } from '../../lib/random.ts'
import { getStudyItemId, type StudyItem } from '../dictionary/studyItem.ts'
import { CHOICE_OPTION_COUNT, pickDistractors, sharesReading } from '../practice/choiceExercises.ts'
import { WORD_IMAGES } from '../../data/wordImages.ts'
import type { LessonSentence } from '../content/course.ts'
import type { LessonExercise } from './types.ts'

import { STUDY_TEXT, STUDY_WORD } from '../../languages/script.ts'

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

/** Option is a StudyItem (listen-choice), a text (fill-blank) or an index (comprehension). */
export function isChoiceCorrect(
  exercise: Exclude<LessonExercise, { type: 'sentence-order' }>,
  choice: StudyItem | string | number,
): boolean {
  switch (exercise.type) {
    case 'listen-choice':
    case 'picture-choice':
      return typeof choice === 'object' && getStudyItemId(choice) === getStudyItemId(exercise.item)
    case 'fill-blank':
      return choice === exercise.answer
    case 'comprehension':
      return choice === exercise.question.answer
  }
}
