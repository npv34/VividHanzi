import type { ContentLanguage } from '../content/types.ts'
import { getMeanings } from '../dictionary/dictionary.ts'
import { getStudyItemId, type StudyItem } from '../dictionary/studyItem.ts'
import { shuffle, type RandomFn } from '../../lib/random.ts'
import type { MeaningResolver } from '../meanings/resolveMeaning.ts'
import type { ExerciseDefinition } from './exerciseDefinitions.ts'
import type { ChoiceExercise, ChoiceExerciseType } from './types.ts'

/** Options per question: the correct one and three distractors. */
export const CHOICE_OPTION_COUNT = 4

/** A short meaning reads at a glance: the first one, and a second if both are short. */
const MAX_MEANING_LABEL_LENGTH = 24
const MAX_MEANINGS = 2

// --- Displayed texts ---------------------------------------------------------

/**
 * Caches the result of `compute` for each dictionary entry. Picking
 * distractors compares an item against the whole dataset (more than 2000
 * entries), so the derived texts are computed only once.
 * WeakMap: if an entry stops existing, its value is released.
 */
function memoizeByEntry<T>(compute: (item: StudyItem) => T): (item: StudyItem) => T {
  const cache = new WeakMap<object, T>()
  return (item) => {
    if (!cache.has(item.entry)) cache.set(item.entry, compute(item))
    return cache.get(item.entry)!
  }
}

/**
 * Meanings that can be shown without revealing the answer. Some CC-CEDICT
 * entries quote the hanzi itself ("eldest (as in 大姐)"): the parenthesis
 * quoting it is removed and, if it still quotes it ("used in 漂亮"), that
 * meaning is discarded.
 */
export function getMeaningClues(item: StudyItem, language: ContentLanguage = 'en'): string[] {
  const characters = Array.from(item.entry.hanzi)
  const mentionsHanzi = (text: string) => characters.some((character) => text.includes(character))

  return getMeanings(item.entry.meanings, language).flatMap((meaning) => {
    const cleaned = meaning.replace(/\s*\([^()]*\)/g, (group) => (mentionsHanzi(group) ? '' : group)).trim()
    return cleaned === '' || mentionsHanzi(cleaned) ? [] : [cleaned]
  })
}

function meaningLabel(item: StudyItem, language: ContentLanguage): string {
  const label: string[] = []
  for (const meaning of getMeaningClues(item, language)) {
    if (label.length === MAX_MEANINGS || (label.length > 0 && [...label, meaning].join('; ').length > MAX_MEANING_LABEL_LENGTH)) break
    label.push(meaning)
  }
  return label.join('; ')
}

const meaningLabels: Record<ContentLanguage, (item: StudyItem) => string> = {
  en: memoizeByEntry((item) => meaningLabel(item, 'en')),
  vi: memoizeByEntry((item) => meaningLabel(item, 'vi') || meaningLabel(item, 'en')),
}

/**
 * Short text with the first meanings: always the first one and, if it fits,
 * the second. In English unless asked for Vietnamese (falling back to English).
 */
export function getMeaningLabel(item: StudyItem, language: ContentLanguage = 'en'): string {
  return meaningLabels[language](item)
}

/**
 * The language dictionary meanings are shown in for items seen together:
 * Vietnamese only if all of them have it, so options never mix languages.
 */
export function dictionaryLanguage(items: readonly StudyItem[], language: ContentLanguage): ContentLanguage {
  return language === 'vi' && items.every((item) => item.entry.meanings.vi !== undefined) ? 'vi' : 'en'
}

/** Pinyin readings: one for words; one or more for characters. */
export function getReadings(item: StudyItem): readonly string[] {
  return item.kind === 'word' ? [item.entry.pinyin] : item.entry.pinyin
}

/**
 * Pinyin of an option. For characters with several readings (了: le, liǎo)
 * only the first one is shown: if the correct option were the only one with
 * a list, it could be guessed from the format.
 */
export function getPinyinLabel(item: StudyItem): string {
  return getReadings(item)[0] ?? ''
}

// --- When two items get confused ---------------------------------------------

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim()
}

/** Individual meanings in every language: "to love; to like (sth)" → "to love", "to like". */
const getGlosses = memoizeByEntry((item: StudyItem): ReadonlySet<string> => {
  const glosses = [...getMeanings(item.entry.meanings), ...(item.entry.meanings.vi ?? [])]
    .flatMap((meaning) => meaning.split(';'))
    .map((gloss) => normalize(gloss.replace(/\([^()]*\)/g, '')))
  return new Set(glosses.filter((gloss) => gloss !== ''))
})

function sharesMeaning(a: StudyItem, b: StudyItem): boolean {
  const glossesOfA = getGlosses(a)
  return [...getGlosses(b)].some((gloss) => glossesOfA.has(gloss))
}

export function sharesReading(a: StudyItem, b: StudyItem): boolean {
  const key = (pinyin: string) => pinyin.toLowerCase().replace(/\s+/g, '')
  const readingsOfA = new Set(getReadings(a).map(key).filter((reading) => reading !== '')) // Korean words have none: not all the same
  return getReadings(b).some((reading) => readingsOfA.has(key(reading)))
}

interface ChoiceRules {
  /** Can this item be asked about or used as an option? */
  isUsable(item: StudyItem): boolean
  /**
   * Would they be ambiguous together in the same question? If a distractor
   * were also a valid answer (a synonym, a shared reading), the question
   * would have two correct answers.
   */
  conflict(a: StudyItem, b: StudyItem): boolean
}

const hasMeaningLabel = (item: StudyItem) => getMeaningLabel(item) !== ''

const CHOICE_RULES: Record<ChoiceExerciseType, ChoiceRules> = {
  'meaning-choice': { isUsable: hasMeaningLabel, conflict: sharesMeaning },
  'pinyin-choice': { isUsable: () => true, conflict: sharesReading },
  'hanzi-choice': {
    isUsable: hasMeaningLabel,
    conflict: (a, b) => a.entry.hanzi === b.entry.hanzi || sharesMeaning(a, b),
  },
}

// --- Distractors and definitions ---------------------------------------------

function hanziLength(item: StudyItem): number {
  return Array.from(item.entry.hanzi).length
}

/**
 * Picks the distractors (wrong answers) walking `pool` in order. It uses items
 * that cannot be confused with the answer or with each other, preferring the
 * same kind (character or word), then the same length: a two-character word
 * among one-character options could be guessed without knowing it. The other
 * kind fills in only when a small pool (a lesson) runs short.
 */
export function pickDistractors(
  type: ChoiceExerciseType,
  item: StudyItem,
  pool: readonly StudyItem[],
  /** Extra confusion check, on top of the rules of `type`. */
  alsoConflicts: (a: StudyItem, b: StudyItem) => boolean = () => false,
  /** Picked already, from a better pool: kept, and filled up from this one. */
  chosen: readonly StudyItem[] = [],
): StudyItem[] {
  const { isUsable } = CHOICE_RULES[type]
  const conflict = (a: StudyItem, b: StudyItem) => CHOICE_RULES[type].conflict(a, b) || alsoConflicts(a, b)
  const itemId = getStudyItemId(item)
  const length = hanziLength(item)

  // The same kind first; the other kind is only looked at if that runs short (cheap on a large pool)
  const ranked = (sameKind: boolean) =>
    pool
      .filter((candidate) => (candidate.kind === item.kind) === sameKind && getStudyItemId(candidate) !== itemId)
      .filter((candidate) => isUsable(candidate) && !conflict(item, candidate))
      // sort is stable: among equal lengths the `pool` order is kept
      .sort((a, b) => Math.abs(hanziLength(a) - length) - Math.abs(hanziLength(b) - length))

  const distractors = [...chosen]
  for (const sameKind of [true, false]) {
    for (const candidate of ranked(sameKind)) {
      if (distractors.length === CHOICE_OPTION_COUNT - 1) return distractors
      if (!distractors.some((distractor) => conflict(distractor, candidate))) distractors.push(candidate)
    }
  }
  return distractors
}

const displayKey = (text: string) => text.trim().toLowerCase()

/**
 * Distractors for a meaning question whose answer is a set-written meaning:
 * only other set-written meanings in the same language (a note only matches
 * notes), with different displayed texts, so the options are all in one language. Returns the source it ended up using
 * ('dictionary' when there are not enough set meanings, picking as before).
 */
export function pickMeaningDistractors(
  item: StudyItem,
  pool: readonly StudyItem[],
  meanings: MeaningResolver,
  /** Other items that may supply set meanings (the session's own), after `pool`. */
  extraSetCandidates: readonly StudyItem[] = [],
): { distractors: StudyItem[]; meaningSource: 'set' | 'dictionary' } {
  const choiceType = 'meaning-choice'
  const answer = meanings(item)
  if (answer.source === 'set') {
    const text = (candidate: StudyItem) => displayKey(meanings(candidate).text)
    const sameLanguage = (candidate: StudyItem) => {
      const resolved = meanings(candidate)
      return resolved.source === 'set' && resolved.lang === answer.lang
    }
    const distractors = pickDistractors(
      choiceType,
      item,
      [...pool, ...extraSetCandidates].filter(sameLanguage),
      (a, b) => text(a) === text(b),
    )
    if (distractors.length === CHOICE_OPTION_COUNT - 1) return { distractors, meaningSource: 'set' }
  }
  // Options in Vietnamese need distractors that have it too (see dictionaryLanguage)
  if (item.entry.meanings.vi) {
    const distractors = pickDistractors(choiceType, item, pool.filter((candidate) => candidate.entry.meanings.vi !== undefined))
    if (distractors.length === CHOICE_OPTION_COUNT - 1) return { distractors, meaningSource: 'dictionary' }
  }
  return { distractors: pickDistractors(choiceType, item, pool), meaningSource: 'dictionary' }
}

/**
 * The session's items that are not in `pool`, shuffled, to pick set meanings
 * from as well (a topic of non-HSK words is not in the HSK pool). Empty (and
 * no random drawn) unless the answer has a set meaning, so dictionary
 * questions build exactly as before.
 */
export function setCandidatesOutside(
  item: StudyItem,
  pool: readonly StudyItem[],
  sessionPool: readonly StudyItem[],
  meanings: MeaningResolver,
  random: RandomFn,
): StudyItem[] {
  if (meanings(item).source !== 'set') return []
  const inPool = new Set(pool.map(getStudyItemId))
  return shuffle(
    sessionPool.filter((candidate) => !inPool.has(getStudyItemId(candidate))),
    random,
  )
}

function createChoiceDefinition(type: ChoiceExerciseType): ExerciseDefinition<ChoiceExercise> {
  return {
    type,
    canBuild: (item, pool) =>
      CHOICE_RULES[type].isUsable(item) && pickDistractors(type, item, pool).length === CHOICE_OPTION_COUNT - 1,
    build: (item, pool, random, meanings, sessionPool = []) => {
      // The pool is shuffled so the distractors change from one session to another
      const shuffled = shuffle(pool, random)
      if (type === 'meaning-choice') {
        const { distractors, meaningSource } = pickMeaningDistractors(
          item,
          shuffled,
          meanings,
          setCandidatesOutside(item, shuffled, sessionPool, meanings, random),
        )
        return { type, item, options: shuffle([item, ...distractors], random), meaningSource }
      }
      const answer = type === 'hanzi-choice' ? meanings(item) : null
      // A set meaning is the question: an option with the same text would be a second correct answer.
      const sameSetText = (candidate: StudyItem) => {
        const resolved = meanings(candidate)
        return resolved.source === 'set' && displayKey(resolved.text) === displayKey(answer?.text ?? '')
      }
      const distractors =
        answer?.source === 'set'
          ? pickDistractors(type, item, shuffled.filter((candidate) => !sameSetText(candidate)))
          : pickDistractors(type, item, shuffled)
      const meaningSource = answer ? answer.source : 'dictionary'
      return { type, item, options: shuffle([item, ...distractors], random), meaningSource }
    },
  }
}

export const meaningChoiceDefinition = createChoiceDefinition('meaning-choice')
export const pinyinChoiceDefinition = createChoiceDefinition('pinyin-choice')
export const hanziChoiceDefinition = createChoiceDefinition('hanzi-choice')

/** Is this option the correct answer? */
export function isCorrectOption(exercise: ChoiceExercise, option: StudyItem): boolean {
  return getStudyItemId(option) === getStudyItemId(exercise.item)
}

/**
 * The meaning to show for an item in a question: the set's if the exercise is
 * built from set meanings, else the dictionary's short label in `language`
 * (see dictionaryLanguage).
 */
export function meaningText(item: StudyItem, source: 'set' | 'dictionary', meanings: MeaningResolver, language: ContentLanguage = 'en'): string {
  return source === 'set' ? meanings(item).text : getMeaningLabel(item, language)
}

/** What a word means, at a glance: the text written for its set or lesson, else the dictionary's short label. */
export function shortMeaning(item: StudyItem, meanings: MeaningResolver): string {
  const { text, source, lang } = meanings(item)
  return (source === 'dictionary' && getMeaningLabel(item, lang === 'vi' ? 'vi' : 'en')) || text
}
